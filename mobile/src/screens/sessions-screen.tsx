import React, { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSessionApp } from "../context/session-context";
import { DEFAULT_API_URL, mobileApi } from "../lib/api";

export function SessionsScreen() {
  const router = useRouter();
  const {
    apiUrl,
    setApiUrl,
    brand,
    packs,
    sessions,
    palette,
    refreshHome,
    selectSession,
    setActiveSession,
  } = useSessionApp();

  const [joinId, setJoinId] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleRefresh = async () => {
    setBusyId("refresh");
    setError(null);
    try {
      await refreshHome();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not reach connected server.");
    } finally {
      setBusyId(null);
    }
  };

  const handleStart = async (packId: string, lang: "ur" | "en" = "ur") => {
    setBusyId(packId);
    setError(null);
    try {
      const sess = await mobileApi.createSession(apiUrl, packId, lang);
      try {
        await selectSession(sess.session_id);
      } catch {
        setActiveSession(sess);
      }
      refreshHome().catch(() => {});
      router.push("/(tabs)/live");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create session");
    } finally {
      setBusyId(null);
    }
  };

  const handleReplay = async (packId: string, lang: "ur" | "en" = "ur") => {
    setBusyId(`replay:${packId}`);
    setError(null);
    try {
      const created = await mobileApi.createSession(apiUrl, packId, lang);
      const replayed = await mobileApi.replayScenario(apiUrl, created.session_id);
      setActiveSession(replayed);
      refreshHome().catch(() => {});
      router.push("/(tabs)/live");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to run replay");
    } finally {
      setBusyId(null);
    }
  };

  const handleJoinSession = async () => {
    if (!joinId.trim()) return;
    setBusyId("join");
    setError(null);
    try {
      await selectSession(joinId.trim());
      router.push("/(tabs)/live");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Session not found");
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenRecent = async (sessionId: string) => {
    setBusyId(`open:${sessionId}`);
    setError(null);
    try {
      await selectSession(sessionId);
      router.push("/(tabs)/live");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load session");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: palette.bg }]}
      contentContainerStyle={styles.content}
    >
      <View style={[styles.heroCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
        <View style={styles.heroTop}>
          <Ionicons name="shield-checkmark" size={24} color={palette.accent} />
          <Text style={[styles.brandName, { color: palette.text }]}>
            {brand?.name || "Sanad"} {brand?.urdu_name || "سند"}
          </Text>
        </View>
        <Text style={[styles.tagline, { color: palette.muted }]}>
          {brand?.tagline || "Field & Accessibility Companion synced live with Institutional Portals."}
        </Text>

        <Text style={[styles.label, { color: palette.muted }]}>Connected Server</Text>
        <View style={styles.row}>
          <TextInput
            value={apiUrl}
            onChangeText={setApiUrl}
            placeholder={DEFAULT_API_URL}
            placeholderTextColor={palette.muted}
            autoCapitalize="none"
            keyboardType="url"
            style={[
              styles.input,
              { backgroundColor: palette.bg, borderColor: palette.border, color: palette.text },
            ]}
          />
          <Pressable
            onPress={() => void handleRefresh()}
            style={[styles.smallBtn, { backgroundColor: palette.elevated }]}
          >
            {busyId === "refresh" ? (
              <ActivityIndicator color={palette.accent} size="small" />
            ) : (
              <Ionicons name="refresh" size={18} color={palette.accent} />
            )}
          </Pressable>
        </View>

        <Text style={[styles.label, { color: palette.muted, marginTop: 10 }]}>
          Join Active Session by ID
        </Text>
        <View style={styles.row}>
          <TextInput
            value={joinId}
            onChangeText={setJoinId}
            placeholder="sess_..."
            placeholderTextColor={palette.muted}
            autoCapitalize="none"
            style={[
              styles.input,
              { backgroundColor: palette.bg, borderColor: palette.border, color: palette.text },
            ]}
          />
          <Pressable
            onPress={() => void handleJoinSession()}
            style={[styles.accentBtn, { backgroundColor: palette.sky }]}
          >
            {busyId === "join" ? (
              <ActivityIndicator color="#090E1A" size="small" />
            ) : (
              <Text style={[styles.accentBtnText, { color: "#090E1A" }]}>Join</Text>
            )}
          </Pressable>
        </View>
      </View>

      {error && (
        <View style={[styles.errorBox, { borderColor: palette.crimson }]}>
          <Text style={{ color: palette.crimson, fontSize: 13, fontWeight: "600" }}>{error}</Text>
        </View>
      )}

      <Text style={[styles.sectionTitle, { color: palette.text }]}>Industry Packs</Text>
      {packs.map((pack) => {
        const lang = pack.language_default || "ur";
        const s1 = pack.speaker_roles?.S1 || "S1";
        const s2 = pack.speaker_roles?.S2 || "S2";
        return (
          <View
            key={pack.pack_id}
            style={[styles.packCard, { backgroundColor: palette.card, borderColor: palette.border }]}
          >
            <View style={styles.packHeader}>
              <Text style={[styles.packTitle, { color: palette.text, flex: 1 }]}>{pack.name}</Text>
              {pack.is_custom && (
                <Text
                  style={[
                    styles.customBadge,
                    { color: palette.sky, borderColor: palette.sky },
                  ]}
                >
                  CUSTOM PACK
                </Text>
              )}
            </View>
            <Text style={[styles.packMeta, { color: palette.accent }]}>
              {pack.industry} · {s1} / {s2}
            </Text>
            <Text style={[styles.packDesc, { color: palette.muted }]}>{pack.description}</Text>

            <View style={styles.btnRow}>
              <Pressable
                onPress={() => void handleStart(pack.pack_id, lang)}
                style={[styles.secondaryBtn, { backgroundColor: palette.elevated }]}
              >
                {busyId === pack.pack_id ? (
                  <ActivityIndicator color={palette.text} size="small" />
                ) : (
                  <Text style={{ color: palette.text, fontWeight: "600", fontSize: 13 }}>
                    Start Live
                  </Text>
                )}
              </Pressable>

              {!pack.is_custom && (
                <Pressable
                  onPress={() => void handleReplay(pack.pack_id, lang)}
                  style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
                >
                  {busyId === `replay:${pack.pack_id}` ? (
                    <ActivityIndicator color={palette.accentText} size="small" />
                  ) : (
                    <Text style={{ color: palette.accentText, fontWeight: "700", fontSize: 13 }}>
                      1-Click Replay
                    </Text>
                  )}
                </Pressable>
              )}
            </View>
          </View>
        );
      })}

      {sessions.length > 0 && (
        <>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>Recent Sessions</Text>
          {sessions.slice(0, 6).map((s) => (
            <Pressable
              key={s.session_id}
              onPress={() => void handleOpenRecent(s.session_id)}
              style={[
                styles.sessionRow,
                { backgroundColor: palette.card, borderColor: palette.border },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ color: palette.text, fontWeight: "600" }}>{s.title}</Text>
                <Text style={{ color: palette.muted, fontSize: 12 }}>
                  {s.session_id} · {s.alerts.length} alerts
                </Text>
              </View>
              <Text
                style={{
                  color: s.hard_veto_active ? palette.crimson : palette.emerald,
                  fontWeight: "700",
                  fontSize: 12,
                }}
              >
                {s.status.toUpperCase()}
              </Text>
            </Pressable>
          ))}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  heroCard: { borderRadius: 16, borderWidth: 1, padding: 16 },
  heroTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  brandName: { fontSize: 20, fontWeight: "700" },
  tagline: { fontSize: 13, marginTop: 6, marginBottom: 12 },
  label: { fontSize: 11, fontWeight: "600", marginBottom: 4 },
  row: { flexDirection: "row", gap: 8, alignItems: "center" },
  input: { flex: 1, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13 },
  smallBtn: { padding: 10, borderRadius: 10, minHeight: 40, minWidth: 40, alignItems: "center", justifyContent: "center" },
  accentBtn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, minHeight: 40, justifyContent: "center" },
  accentBtnText: { fontWeight: "700", fontSize: 13 },
  errorBox: { borderWidth: 1, borderRadius: 12, padding: 12, backgroundColor: "rgba(239,68,68,0.1)" },
  sectionTitle: { fontSize: 16, fontWeight: "700", marginTop: 8 },
  packCard: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 6 },
  packHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  customBadge: {
    fontSize: 10,
    fontWeight: "700",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  packTitle: { fontSize: 15, fontWeight: "700" },
  packMeta: { fontSize: 12, fontWeight: "600" },
  packDesc: { fontSize: 12, lineHeight: 18 },
  btnRow: { flexDirection: "row", gap: 8, marginTop: 8 },
  secondaryBtn: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 11, borderRadius: 10, minHeight: 44 },
  primaryBtn: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 11, borderRadius: 10, minHeight: 44 },
  sessionRow: { flexDirection: "row", alignItems: "center", borderRadius: 12, borderWidth: 1, padding: 12 },
});
