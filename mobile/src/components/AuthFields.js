import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "../lib/AppContext";
import { Icon } from "./icons";
import { Field, Tap } from "./ui";

export function EmailField({ valid, ...props }) {
  const t = useTheme();
  return (
    <Field
      icon="mail"
      placeholder="Email address"
      autoCapitalize="none"
      autoComplete="email"
      autoCorrect={false}
      keyboardType="email-address"
      textContentType="emailAddress"
      returnKeyType="next"
      accessibilityLabel="Email address"
      valid={valid}
      right={valid ? <View accessible accessibilityLabel="Email looks good"><Icon name="check" color={t.good} size={18} strokeWidth={2.2} /></View> : null}
      {...props}
    />
  );
}

export function PasswordField({ isNew, ...props }) {
  const t = useTheme();
  const [show, setShow] = useState(false);
  return (
    <Field
      icon="lock"
      placeholder={isNew ? "Password (8+ characters)" : "Password"}
      accessibilityLabel="Password"
      secureTextEntry={!show}
      autoCapitalize="none"
      autoCorrect={false}
      autoComplete={isNew ? "new-password" : "current-password"}
      textContentType={isNew ? "newPassword" : "password"}
      returnKeyType="go"
      right={
        <Tap onPress={() => setShow((s) => !s)} accessibilityRole="button" accessibilityLabel={show ? "Hide password" : "Show password"} hitSlop={12} style={{ padding: 4 }}>
          <Icon name={show ? "eyeOff" : "eye"} color={t.muted} size={20} />
        </Tap>
      }
      {...props}
    />
  );
}
