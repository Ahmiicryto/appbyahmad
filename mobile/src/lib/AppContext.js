import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useColorScheme } from "react-native";
import { makeTheme } from "../theme/themes";
import { api, setAuthToken, setUnauthorizedHandler } from "./api";
import { setErrorReportingToken } from "./errorReporting";
import { logOutPurchases } from "./purchases";
import { unregisterPushAsync } from "./push";
import { getItem, setItem } from "./storage";

const TOKEN_KEY = "aba_token";
const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [state, setState] = useState({ loading: true, token: null, user: null, profile: null });
  // Lets onboarding preview a colour / light-dark choice before it is saved.
  const [previewTheme, setPreviewTheme] = useState(null);
  const [previewAppearance, setPreviewAppearance] = useState(null);
  const system = useColorScheme();

  const signOut = useCallback(async () => {
    // Stop push to this device before the token that authorizes the call is cleared.
    await unregisterPushAsync().catch(() => {});
    await logOutPurchases();
    setAuthToken(null);
    setErrorReportingToken(null);
    await setItem(TOKEN_KEY, null);
    setState({ loading: false, token: null, user: null, profile: null });
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(signOut);
    (async () => {
      const token = await getItem(TOKEN_KEY);
      if (!token) return setState((s) => ({ ...s, loading: false }));
      setAuthToken(token);
      setErrorReportingToken(token);
      try {
        const me = await api("/auth/me");
        setState({ loading: false, token, user: me.user, profile: me.profile });
      } catch (err) {
        // Offline: keep the session; the screens will show a retry state.
        if (err.status === 0) setState({ loading: false, token, user: null, profile: null });
        else await signOut();
      }
    })();
  }, [signOut]);

  // remember=false keeps the session only until the app is closed.
  const signIn = useCallback(async (mode, email, password, { remember = true } = {}) => {
    const r = await api(mode === "register" ? "/auth/register" : "/auth/login", { method: "POST", body: { email, password } });
    setAuthToken(r.token);
    setErrorReportingToken(r.token);
    await setItem(TOKEN_KEY, remember ? r.token : null);
    setState({ loading: false, token: r.token, user: r.user, profile: r.profile });
  }, []);

  // Re-reads plan/role, e.g. after a payment.
  const refreshUser = useCallback(async () => {
    const me = await api("/auth/me");
    setState((s) => ({ ...s, user: me.user, profile: me.profile }));
    return me.user;
  }, []);

  const updateProfile = useCallback(async (fields) => {
    const r = await api("/profile", { method: "PATCH", body: fields });
    setState((s) => ({ ...s, profile: r.profile }));
    return r.profile;
  }, []);

  const value = useMemo(() => {
    const themeKey = previewTheme || state.profile?.theme || "male";
    const appearance = previewAppearance || state.profile?.appearance || "auto";
    const mode = appearance === "auto" ? (system === "light" ? "light" : "dark") : appearance;
    return {
      ...state,
      signedIn: Boolean(state.token),
      onboarded: Boolean(state.profile?.onboarded),
      theme: makeTheme(themeKey, mode),
      themeKey,
      appearance,
      setPreviewTheme,
      setPreviewAppearance,
      signIn,
      signOut,
      updateProfile,
      refreshUser
    };
  }, [state, previewTheme, previewAppearance, system, signIn, signOut, updateProfile, refreshUser]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export const useApp = () => useContext(AppContext);

// Lets a screen render in a fixed palette (e.g. the photo-backed sign-in is always dark).
const ThemeOverride = createContext(null);
export function ThemeScope({ theme, children }) {
  return <ThemeOverride.Provider value={theme}>{children}</ThemeOverride.Provider>;
}
export function useTheme() {
  const scoped = useContext(ThemeOverride);
  const app = useContext(AppContext);
  return scoped || app.theme;
}
