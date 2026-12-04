// Calming sounds for Focus and Sleep: one sound plays at a time, looping, with an optional timer that fades it out.
// Keeps playing with the screen locked (background audio is turned on in app.json).
import { createAudioPlayer, setAudioModeAsync } from "expo-audio";
import { useEffect, useState } from "react";

export const SOUNDS = [
  { key: "rain", label: "Rain", icon: "cloud", file: require("../../assets/sounds/rain.m4a") },
  { key: "ocean", label: "Ocean", icon: "wave", file: require("../../assets/sounds/ocean.m4a") },
  { key: "wind", label: "Wind", icon: "wind", file: require("../../assets/sounds/wind.m4a") },
  { key: "brown", label: "Brown noise", icon: "moon", file: require("../../assets/sounds/brown.m4a") },
  { key: "pink", label: "Pink noise", icon: "sparkles", file: require("../../assets/sounds/pink.m4a") },
  { key: "white", label: "White noise", icon: "sun", file: require("../../assets/sounds/white.m4a") }
];

export const TIMER_CHOICES = [15, 30, 45, 60, 90]; // minutes; null = until stopped

let player = null;
let fadeTimer = null;
let stopTimer = null;
let modeSet = false;
let state = { playing: null, volume: 0.7, endsAt: null };
const listeners = new Set();
const emit = (patch) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l(state));
};

async function ensureMode() {
  if (modeSet) return;
  modeSet = true;
  try {
    await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: "mixWithOthers", allowsRecording: false, shouldRouteThroughEarpiece: false });
  } catch {
    // Not supported on this platform (web): sounds still play while the app is open.
  }
}

function clearTimers() {
  clearInterval(fadeTimer);
  clearTimeout(stopTimer);
  fadeTimer = null;
  stopTimer = null;
}

// Moves the volume to `to` over `ms`, then calls `done`.
function fade(to, ms, done) {
  clearInterval(fadeTimer);
  if (!player) return done?.();
  const from = player.volume ?? 0;
  const steps = Math.max(1, Math.round(ms / 50));
  let i = 0;
  fadeTimer = setInterval(() => {
    i++;
    if (player) player.volume = from + ((to - from) * i) / steps;
    if (i >= steps) {
      clearInterval(fadeTimer);
      fadeTimer = null;
      done?.();
    }
  }, 50);
}

export async function playSound(key, { minutes = null } = {}) {
  const sound = SOUNDS.find((s) => s.key === key);
  if (!sound) return;
  await ensureMode();
  clearTimers();
  if (player) {
    player.replace(sound.file);
  } else {
    player = createAudioPlayer(sound.file);
  }
  player.loop = true;
  player.volume = 0;
  player.play();
  fade(state.volume, 1200);
  emit({ playing: key });
  setSoundTimer(minutes);
}

export function setSoundTimer(minutes) {
  clearTimeout(stopTimer);
  if (!minutes) return emit({ endsAt: null });
  const ms = minutes * 60 * 1000;
  stopTimer = setTimeout(() => stopSound(8000), ms);
  emit({ endsAt: Date.now() + ms });
}

export function stopSound(fadeMs = 800) {
  clearTimeout(stopTimer);
  if (!player || !state.playing) return emit({ playing: null, endsAt: null });
  emit({ playing: null, endsAt: null });
  fade(0, fadeMs, () => {
    player?.pause();
  });
}

export function setSoundVolume(v) {
  const volume = Math.max(0, Math.min(1, v));
  if (player && state.playing && !fadeTimer) player.volume = volume;
  emit({ volume });
}

export function useSound() {
  const [s, set] = useState(state);
  useEffect(() => {
    listeners.add(set);
    set(state);
    return () => listeners.delete(set);
  }, []);
  return s;
}
