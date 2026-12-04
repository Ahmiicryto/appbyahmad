import { Manrope_400Regular, Manrope_500Medium, Manrope_600SemiBold, Manrope_700Bold } from "@expo-google-fonts/manrope";
import {
  PlayfairDisplay_400Regular,
  PlayfairDisplay_400Regular_Italic,
  PlayfairDisplay_500Medium,
  PlayfairDisplay_500Medium_Italic
} from "@expo-google-fonts/playfair-display";
import { useFonts } from "expo-font";

// Playfair Display for headings and italic highlights, Manrope for everything else.
// Each weight is its own font family, so text never relies on synthetic bold.
export function useAppFonts() {
  const [loaded, error] = useFonts({
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
    PlayfairDisplay_400Regular,
    PlayfairDisplay_400Regular_Italic,
    PlayfairDisplay_500Medium,
    PlayfairDisplay_500Medium_Italic
  });
  // A font that fails to load falls back to the system font rather than blocking the app.
  return loaded || Boolean(error);
}

const SANS = { 400: "Manrope_400Regular", 500: "Manrope_500Medium", 600: "Manrope_600SemiBold", 700: "Manrope_700Bold" };

// Font family for a weight. Manrope tops out at 700 here: heavier weights read as shouty next to Playfair.
export function fontFor(weight = "500", serif = false, italic = false) {
  const w = Number(weight === "normal" ? 400 : weight === "bold" ? 700 : weight) || 500;
  if (serif) {
    if (italic) return w >= 500 ? "PlayfairDisplay_500Medium_Italic" : "PlayfairDisplay_400Regular_Italic";
    return w >= 500 ? "PlayfairDisplay_500Medium" : "PlayfairDisplay_400Regular";
  }
  return SANS[w >= 700 ? 700 : w >= 600 ? 600 : w >= 500 ? 500 : 400];
}

export const FONT = { regular: SANS[400], medium: SANS[500], semibold: SANS[600], bold: SANS[700], serif: "PlayfairDisplay_500Medium", serifItalic: "PlayfairDisplay_400Regular_Italic" };
