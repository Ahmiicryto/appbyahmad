import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { useTheme } from "../lib/AppContext";
import { SOUNDS, TIMER_CHOICES, playSound, setSoundTimer, setSoundVolume, stopSound, useSound } from "../lib/sounds";
import { Icon } from "./icons";
import { Card, Chip, Icon3D, T, Tap } from "./ui";

const VOLUMES = [0.3, 0.5, 0.7, 1];

function left(endsAt) {
  const s = Math.max(0, Math.round((endsAt - Date.now()) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// Sound tiles + timer + volume. `timer` shows the sleep timer chips (Sleep screen); Focus stops sound with the session.
export function SoundPicker({ title = "Sounds", timer = false, tone = "indigo" }) {
  const t = useTheme();
  const s = useSound();
  const [mins, setMins] = useState(timer ? 30 : null);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!s.endsAt) return undefined;
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [s.endsAt]);

  const pick = (key) => (s.playing === key ? stopSound() : playSound(key, { minutes: timer ? mins : null }));

  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Icon3D name="music" tone={tone} size={34} />
        <View style={{ flex: 1 }}>
          <T v="h3">{title}</T>
          <T v="tiny" muted>{s.playing ? `Playing ${SOUNDS.find((x) => x.key === s.playing)?.label.toLowerCase()}${s.endsAt ? ` · stops in ${left(s.endsAt)}` : ""}` : "Tap a sound to play. It keeps playing when the screen locks."}</T>
        </View>
        {s.playing ? (
          <Tap onPress={() => stopSound()} accessibilityRole="button" accessibilityLabel="Stop sound" hitSlop={8}>
            <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: t.soft }}>
              <Icon name="pause" color={t.ink} size={16} />
            </View>
          </Tap>
        ) : null}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {SOUNDS.map((x) => {
          const on = s.playing === x.key;
          return (
            <Tap key={x.key} guard={250} onPress={() => pick(x.key)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${on ? "Stop" : "Play"} ${x.label}`} style={{ width: "31.5%", flexGrow: 1 }}>
              <View style={{ alignItems: "center", gap: 6, paddingVertical: 12, borderRadius: 16, backgroundColor: on ? t.acc : t.s1, borderWidth: 1, borderColor: on ? t.acc : t.line }}>
                <Icon name={x.icon} color={on ? t.onAcc : t.ink} size={22} />
                <T v="tiny" style={{ fontWeight: "700" }} color={on ? t.onAcc : t.sub}>{x.label}</T>
              </View>
            </Tap>
          );
        })}
      </View>
      {timer ? (
        <View style={{ gap: 6 }}>
          <T v="tiny" muted style={{ fontWeight: "700" }}>Sleep timer</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {[...TIMER_CHOICES, null].map((m) => (
              <Chip key={String(m)} label={m ? `${m} min` : "All night"} selected={mins === m} onPress={() => { setMins(m); if (s.playing) setSoundTimer(m); }} />
            ))}
          </ScrollView>
        </View>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Icon name="music" color={t.muted} size={14} />
        <T v="tiny" muted style={{ fontWeight: "700" }}>Volume</T>
        <View style={{ flex: 1, flexDirection: "row", gap: 6 }}>
          {VOLUMES.map((v) => (
            <Tap key={v} guard={100} onPress={() => setSoundVolume(v)} accessibilityRole="radio" accessibilityState={{ checked: s.volume === v }} accessibilityLabel={`Volume ${Math.round(v * 100)}%`} style={{ flex: 1 }}>
              <View style={{ height: 8 + v * 14, alignSelf: "stretch", marginTop: 22 - (8 + v * 14), borderRadius: 4, backgroundColor: s.volume >= v ? t.ink : t.track }} />
            </Tap>
          ))}
        </View>
      </View>
    </Card>
  );
}
