import { FONT } from "../../theme/fonts";
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, ScrollView, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AiError } from "../../components/AiCard";
import { Icon } from "../../components/icons";
import { Button, Card, Field, Glass, GlassBackground, T, TAB_BAR_SPACE, Tap, Em } from "../../components/ui";
import { Lumi } from "../../components/Lumi";
import { alpha } from "../../theme/themes";
import { api } from "../../lib/api";
import { useApp, useTheme } from "../../lib/AppContext";
import { useAppConfig } from "../../lib/appConfig";
import { confirm } from "../../lib/confirm";
import { getItem, setItem } from "../../lib/storage";

const STARTERS = [
  "What should I focus on today?",
  "Am I on track with my goals this week?",
  "I only have 30 minutes. What's the best use of it?",
  "Help me break my biggest goal into steps."
];

const LAST = "last_chat_id";

export default function Assistant() {
  const t = useTheme();
  const { profile } = useApp();
  const { config } = useAppConfig();
  const [chats, setChats] = useState(null);
  const [chatId, setChatId] = useState(null); // null = a new chat that isn't saved until the first message
  const [messages, setMessages] = useState(null);
  const [usage, setUsage] = useState(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [listOpen, setListOpen] = useState(false);
  const scroll = useRef(null);
  const opened = useRef(undefined); // undefined until the first load; null = new unsaved chat
  const current = chats?.find((c) => c.id === chatId);

  const openChat = useCallback(async (id) => {
    opened.current = id;
    setChatId(id);
    setError(null);
    setNotice(null);
    setItem(LAST, id);
    if (!id) return setMessages([]);
    setMessages(null);
    try {
      const r = await api(`/ai/chats/${id}/messages`);
      setMessages(r.messages);
      setUsage(r.usage);
    } catch (err) {
      setMessages([]);
      setError(err);
    }
  }, []);

  const load = useCallback(async () => {
    try {
      const r = await api("/ai/chats");
      setChats(r.chats);
      setUsage(r.usage);
      // Reopen the chat you were in, or the most recent one.
      const cur = opened.current;
      if (cur === null || (cur && r.chats.some((c) => c.id === cur))) return;
      const last = await getItem(LAST);
      openChat(r.chats.find((c) => c.id === last)?.id ?? r.chats[0]?.id ?? null);
    } catch (err) {
      setChats([]);
      setMessages([]);
      setError(err);
    }
  }, [openChat]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function send(body = text) {
    const msg = body.trim();
    if (!msg || sending) return;
    setText("");
    setError(null);
    setSending(true);
    setMessages((m) => [...(m ?? []), { id: `local-${Date.now()}`, role: "user", content: msg }]);
    try {
      let id = chatId;
      if (!id) {
        const c = await api("/ai/chats", { method: "POST", body: {} });
        id = c.chat.id;
        opened.current = id;
        setChatId(id);
        setItem(LAST, id);
      }
      const r = await api(`/ai/chats/${id}/messages`, { method: "POST", body: { text: msg } });
      setMessages((m) => [...m, r.message]);
      setUsage(r.usage);
      setNotice(r.notice || null);
      setChats((cs) => [r.chat, ...(cs ?? []).filter((c) => c.id !== r.chat.id)]);
    } catch (err) {
      setError(err);
      setMessages((m) => m.slice(0, -1));
      setText(msg);
    } finally {
      setSending(false);
    }
  }

  async function removeChat(c) {
    if (!(await confirm("Delete this chat?", `"${c.title}" will be deleted. This can't be undone.`, "Delete"))) return;
    await api(`/ai/chats/${c.id}`, { method: "DELETE" }).catch(() => {});
    const rest = (chats ?? []).filter((x) => x.id !== c.id);
    setChats(rest);
    if (c.id === chatId) openChat(rest[0]?.id ?? null);
  }

  async function renameChat(c, title) {
    try {
      const r = await api(`/ai/chats/${c.id}`, { method: "PATCH", body: { title } });
      setChats((cs) => cs.map((x) => (x.id === c.id ? { ...x, title: r.chat.title } : x)));
    } catch {
      /* keeps the old name */
    }
  }

  if (config.features?.assistant === false) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <GlassBackground />
        <SafeAreaView edges={["top"]} style={{ flex: 1, padding: 18, gap: 12 }}>
          <T v="h1">Chat with <Em>Lumi.</Em></T>
          <Card><T v="h3">Coming soon</T><T muted>Your AI coach isn't available yet. We'll let you know when it's ready.</T></Card>
        </SafeAreaView>
      </View>
    );
  }

  const empty = messages && messages.length === 0;
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <GlassBackground />
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 18, paddingTop: 6, paddingBottom: 10, gap: 10 }}>
            <Tap onPress={() => setListOpen(true)} accessibilityRole="button" accessibilityLabel="Your chats" hitSlop={8}>
              <View style={{ width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: t.line, backgroundColor: t.s1, alignItems: "center", justifyContent: "center" }}><Icon name="list" color={t.text} size={18} /></View>
            </Tap>
            <View style={{ flex: 1 }}>
              <T v="h2" serif numberOfLines={1}>{current ? current.title : <>Chat with <Em>Lumi.</Em></>}</T>
              <T v="tiny" muted numberOfLines={1}>{chats?.length ? `${chats.length} chat${chats.length === 1 ? "" : "s"} · history is saved` : "Knows your goals, tasks and how your week is going."}</T>
            </View>
            {chatId ? (
              <Tap onPress={() => openChat(null)} accessibilityRole="button" accessibilityLabel="New chat" hitSlop={8}>
                <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.acc, alignItems: "center", justifyContent: "center" }}><Icon name="pencil" color={t.onAcc} size={17} /></View>
              </Tap>
            ) : null}
          </View>

          <ScrollView
            ref={scroll}
            onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
            contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 16, gap: 10, flexGrow: 1 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {!messages && <ActivityIndicator color={t.ink} style={{ marginTop: 40 }} />}
            {empty && (
              <View style={{ flex: 1, justifyContent: "flex-end", gap: 10 }}>
                <View style={{ alignItems: "center", gap: 8, marginBottom: 12 }}>
                  <Lumi size={72} smile />
                  <T v="h1" style={{ textAlign: "center", fontSize: 24, marginTop: 8 }}>{profile?.name ? <>How can I help, <Em>{profile.name.split(" ")[0]}?</Em></> : <>How can I <Em>help?</Em></>}</T>
                  <T v="small" muted style={{ textAlign: "center", maxWidth: 290, lineHeight: 19 }}>Ask about your goals, your week, or what to do next. Answers are based on your own data.</T>
                </View>
                {STARTERS.map((s) => (
                  <Tap key={s} onPress={() => send(s)} accessibilityRole="button">
                    {({ pressed }) => (
                      <Glass radius={16} style={{ paddingVertical: 12, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 10, opacity: pressed ? 0.85 : 1 }}>
                        <T v="small" style={{ flex: 1, fontWeight: "600" }}>{s}</T>
                        <Icon name="send" color={t.muted} size={15} />
                      </Glass>
                    )}
                  </Tap>
                ))}
              </View>
            )}
            {messages?.map((m) => <Bubble key={m.id} m={m} />)}
            {sending && (
              <View style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6 }}>
                <ActivityIndicator size="small" color={t.ink} />
                <T v="small" muted>Lumi is thinking…</T>
              </View>
            )}
            {error ? <Card highlight={t.line}><AiError error={error} /></Card> : null}
            {notice ? <T v="tiny" muted style={{ textAlign: "center", fontWeight: "500" }}>{notice}</T> : null}
          </ScrollView>

          <View style={{ paddingHorizontal: 14, paddingBottom: TAB_BAR_SPACE - 18, paddingTop: 6 }}>
            <Glass radius={28} style={{ flexDirection: "row", alignItems: "flex-end", paddingLeft: 8, paddingRight: 7, paddingVertical: 7, gap: 10, backgroundColor: t.chat, borderColor: t.line }}>
              <View style={{ paddingBottom: 3 }}><Lumi size={34} float={false} /></View>
              <TextInput
                value={text}
                onChangeText={setText}
                placeholder="Chat with Lumi..."
                placeholderTextColor={alpha(t.onChat, 0.6)}
                multiline
                maxLength={2000}
                accessibilityLabel="Message to your coach"
                style={[{ flex: 1, minHeight: 40, maxHeight: 120, color: t.onChat, fontSize: 16, fontFamily: FONT.regular, paddingTop: 10, paddingBottom: 10 }, Platform.OS === "web" && { outlineStyle: "none" }]}
              />
              <Tap onPress={() => send()} disabled={!text.trim() || sending} accessibilityRole="button" accessibilityLabel="Send"
                style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: text.trim() && !sending ? t.pop : alpha(t.onChat, 0.12), alignItems: "center", justifyContent: "center" }}>
                <Icon name="arrowUp" color={text.trim() && !sending ? t.onPop : alpha(t.onChat, 0.6)} size={18} strokeWidth={2.2} />
              </Tap>
            </Glass>
            {usage && usage.limit <= 50 ? (
              <T v="tiny" muted style={{ textAlign: "center", marginTop: 6, fontWeight: "500" }}>{usage.remaining} of {usage.limit} AI requests left today</T>
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
      <ChatList
        open={listOpen}
        chats={chats ?? []}
        current={chatId}
        onClose={() => setListOpen(false)}
        onOpen={(id) => { setListOpen(false); openChat(id); }}
        onDelete={removeChat}
        onRename={renameChat}
      />
    </View>
  );
}

const ago = (d) => {
  const m = Math.round((Date.now() - new Date(d)) / 60000);
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  if (m < 1440) return `${Math.round(m / 60)}h`;
  if (m < 10080) return `${Math.round(m / 1440)}d`;
  return new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric" });
};

// Saved conversations: open, rename, delete, or start a new one.
function ChatList({ open, chats, current, onClose, onOpen, onDelete, onRename }) {
  const t = useTheme();
  const [editing, setEditing] = useState(null);
  const [name, setName] = useState("");
  const [q, setQ] = useState("");
  const shown = q.trim() ? chats.filter((c) => `${c.title} ${c.preview ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())) : chats;
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Tap guard={0} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.45)" }} onPress={onClose} accessibilityLabel="Close" />
      <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, maxHeight: "82%", borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 10, paddingHorizontal: 16, paddingBottom: 28, gap: 12, backgroundColor: t.solid, borderWidth: 1, borderColor: t.line }}>
        <View style={{ alignSelf: "center", width: 40, height: 5, borderRadius: 3, backgroundColor: t.hi }} />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <T v="h2" serif style={{ flex: 1 }}>Your chats</T>
          <Button small title="New chat" icon="plus" onPress={() => onOpen(null)} />
        </View>
        {chats.length > 4 ? <Field icon="search" placeholder="Search chats" value={q} onChangeText={setQ} accessibilityLabel="Search chats" /> : null}
        <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 8 }} keyboardShouldPersistTaps="handled">
          {!chats.length ? <T v="small" muted style={{ textAlign: "center", paddingVertical: 20 }}>No chats yet. Start one and it will be saved here.</T> : null}
          {shown.map((c) =>
            editing === c.id ? (
              <View key={c.id} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Field style={{ flex: 1 }} value={name} onChangeText={setName} autoFocus maxLength={80} accessibilityLabel="Chat name" onSubmitEditing={() => { if (name.trim()) onRename(c, name.trim()); setEditing(null); }} />
                <Button small title="Save" disabled={!name.trim()} onPress={() => { onRename(c, name.trim()); setEditing(null); }} />
              </View>
            ) : (
              <Tap key={c.id} onPress={() => onOpen(c.id)} accessibilityRole="button" accessibilityLabel={`Open ${c.title}`}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 16, backgroundColor: c.id === current ? t.soft : t.s1, borderWidth: 1, borderColor: c.id === current ? t.pbd : t.line }}>
                  <Icon name="chat" color={c.id === current ? t.ink : t.muted} size={18} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                      <T v="small" style={{ flex: 1, fontWeight: "700" }} numberOfLines={1}>{c.title}</T>
                      <T v="tiny" muted>{ago(c.updated_at)}</T>
                    </View>
                    {c.preview ? <T v="tiny" muted numberOfLines={1}>{c.preview}</T> : null}
                  </View>
                  <Tap onPress={() => { setName(c.title); setEditing(c.id); }} accessibilityRole="button" accessibilityLabel={`Rename ${c.title}`} hitSlop={8}>
                    <Icon name="pencil" color={t.muted} size={16} />
                  </Tap>
                  <Tap onPress={() => onDelete(c)} accessibilityRole="button" accessibilityLabel={`Delete ${c.title}`} hitSlop={8}>
                    <Icon name="trash" color={t.muted} size={16} />
                  </Tap>
                </View>
              </Tap>
            )
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

function Bubble({ m }) {
  const t = useTheme();
  const mine = m.role === "user";
  if (mine) {
    return (
      <View style={{ alignSelf: "flex-end", maxWidth: "84%", backgroundColor: t.acc, borderRadius: 20, borderBottomRightRadius: 6, paddingHorizontal: 14, paddingVertical: 10 }}>
        <T color={t.onAcc} style={{ lineHeight: 22 }}>{m.content}</T>
      </View>
    );
  }
  return (
    <Glass radius={20} style={{ alignSelf: "flex-start", maxWidth: "90%", borderBottomLeftRadius: 6, paddingHorizontal: 14, paddingVertical: 11 }}>
      <Formatted text={m.content} />
    </Glass>
  );
}

// Minimal formatting for coach replies: paragraphs, "- " bullets, "1." steps and **bold**.
function Formatted({ text }) {
  const t = useTheme();
  const lines = String(text).split("\n");
  const inline = (s, key) =>
    s.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith("**") && part.endsWith("**") ? <T key={`${key}-${i}`} style={{ fontWeight: "700", lineHeight: 22 }}>{part.slice(2, -2)}</T> : part
    );
  return (
    <View style={{ gap: 6 }}>
      {lines.map((raw, i) => {
        const line = raw.trimEnd();
        if (!line.trim()) return null;
        const bullet = line.match(/^\s*[-*•]\s+(.*)/);
        const step = line.match(/^\s*(\d+)[.)]\s+(.*)/);
        if (bullet || step) {
          return (
            <View key={i} style={{ flexDirection: "row", gap: 8 }}>
              <T color={t.ink} style={{ fontWeight: "700", lineHeight: 22, minWidth: 14 }}>{step ? `${step[1]}.` : "•"}</T>
              <T style={{ flex: 1, lineHeight: 22 }}>{inline(step ? step[2] : bullet[1], i)}</T>
            </View>
          );
        }
        const heading = line.match(/^#{1,4}\s+(.*)/);
        if (heading) return <T key={i} v="h3">{heading[1]}</T>;
        return <T key={i} style={{ lineHeight: 22 }}>{inline(line, i)}</T>;
      })}
    </View>
  );
}
