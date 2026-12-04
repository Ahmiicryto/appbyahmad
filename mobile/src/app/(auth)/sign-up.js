import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { EmailField, PasswordField } from "../../components/AuthFields";
import { PhotoBackdrop } from "../../components/AuthHero";
import { Icon } from "../../components/icons";
import { Button, Card, Checkbox, Chevron, Chip, Em, Field, IconButton, Rise, T, Tap } from "../../components/ui";
import { useApp, useTheme } from "../../lib/AppContext";
import { useAppConfig } from "../../lib/appConfig";
import { back, swap } from "../../lib/nav";
import { Legal } from "./welcome";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Saved as profile.focus_areas; the order follows each palette's mockup.
const GOALS = {
  glacier: [["fitness", "Fitness"], ["finances", "Finances"], ["productivity", "Productivity"], ["health", "Health"], ["growth", "Personal Growth"], ["focus", "Focus"], ["balance", "Balance"], ["career", "Career"], ["wellbeing", "Wellbeing"]],
  maroon: [["wellbeing", "Wellbeing"], ["goals", "Goals"], ["fitness", "Fitness"], ["productivity", "Productivity"], ["finances", "Finances"], ["balance", "Balance"], ["growth", "Personal Growth"], ["habits", "Habits"]]
};

// 0-4: length, mixed case, numbers, symbols.
export function passwordScore(pw) {
  if (!pw) return 0;
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 12) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  return pw.length < 8 ? Math.min(s, 1) : Math.min(4, s);
}
const LEVELS = ["Use at least 8 characters", "Weak. Add numbers or symbols", "Okay. A bit longer is better", "Good password", "Strong password"];

export default function SignUp() {
  const t = useTheme();
  const { signIn, updateProfile } = useApp();
  const { config } = useAppConfig();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [goals, setGoals] = useState([]);
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const score = passwordScore(password);
  const emailOk = EMAIL.test(email.trim());
  const ready = emailOk && password.length >= 8 && score >= 2 && agree;
  const colors = [t.track, t.bad, t.c2, t.ink, t.good];
  const toggle = (k) => setGoals((g) => (g.includes(k) ? g.filter((x) => x !== k) : [...g, k]));

  async function submit() {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      await signIn("register", email.trim(), password);
    } catch (err) {
      setError(err);
      setBusy(false);
      return;
    }
    // The account exists now; name and goals are a bonus, so a failure here doesn't block sign-up.
    const fields = { ...(name.trim() ? { name: name.trim() } : null), ...(goals.length ? { focus_areas: goals } : null) };
    if (Object.keys(fields).length) await updateProfile(fields).catch(() => {});
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <PhotoBackdrop window="top" height={340} />
      <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1 }}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 8, paddingBottom: 28, gap: 18 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <IconButton label="Back" onPress={() => back()}><Chevron color={t.text} size={18} /></IconButton>

            <Rise style={{ gap: 10, marginTop: 4 }}>
              <T v="display">Create{"\n"}your Elauxi <Em size={38}>account.</Em></T>
              <T color={t.sub} style={{ maxWidth: 300 }}>Set up your space, tell us what matters, and let Lumi tailor your experience.</T>
            </Rise>

            {config.signupOpen === false ? (
              <Card><T v="h2">Sign-ups are paused</T><T muted>We're not taking new accounts right now. Please check back soon.</T></Card>
            ) : (
              <>
                <Rise delay={80} style={{ gap: 10 }}>
                  <Field icon="user" placeholder="Full name" accessibilityLabel="Full name" value={name} onChangeText={setName} autoComplete="name" textContentType="name" returnKeyType="next" />
                  <EmailField value={email} onChangeText={setEmail} valid={emailOk} error={error?.fields?.email?.[0]} />
                  <PasswordField value={password} onChangeText={setPassword} isNew error={error?.fields?.password?.[0]} />
                  {password ? (
                    <View style={{ gap: 6 }}>
                      <View style={{ flexDirection: "row", gap: 6 }} accessible accessibilityLabel={`Password strength: ${LEVELS[score]}`}>
                        {[1, 2, 3, 4].map((i) => (
                          <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: score >= i ? colors[score] : t.track }} />
                        ))}
                      </View>
                      <T v="tiny" color={score >= 3 ? t.good : t.muted}>{LEVELS[score]}</T>
                    </View>
                  ) : null}
                </Rise>

                <Rise delay={140} style={{ gap: 4 }}>
                  <T v="h2" style={{ fontSize: 18 }}>What are your main goals right now?</T>
                  <T v="small" muted>Choose a few to personalize your experience.</T>
                  <View accessibilityRole="list" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
                    {(GOALS[t.family] ?? GOALS.glacier).map(([k, label]) => (
                      <Chip key={k} label={label} selected={goals.includes(k)} onPress={() => toggle(k)} accessibilityRole="checkbox" />
                    ))}
                  </View>
                </Rise>

                <Rise delay={200} style={{ gap: 12 }}>
                  <Checkbox checked={agree} onChange={setAgree}><Legal inline /></Checkbox>
                  {error && !error.fields ? <T v="small" color={t.bad} style={{ fontWeight: "600" }}>{error.message}</T> : null}
                  <Button title="Create account" iconRight="arrowRight" onPress={submit} busy={busy} disabled={!ready} />
                  <Tap onPress={() => swap("/sign-in")} accessibilityRole="button" style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
                    <T v="small" color={t.sub}>Already have an account? <T v="small" style={{ fontWeight: "700" }}>Sign in</T></T>
                  </Tap>
                  <View style={{ flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center" }}>
                    <Icon name="lock" color={t.muted} size={13} />
                    <T v="tiny" muted>Encrypted. We never sell your data.</T>
                  </View>
                </Rise>
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}
