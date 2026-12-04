import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { useSessionApp } from "../context/session-context";
import { mobileApi } from "../lib/api";

const URDU_SCRIPT_RE = /[\u0600-\u06FF]/;

function hasUrduScript(text?: string | null): boolean {
  return Boolean(text && URDU_SCRIPT_RE.test(text));
}

export function LiveFieldScreen() {
  const {
    apiUrl,
    activeSession,
    setActiveSession,
    wsConnected,
    largeCaptions,
    setLargeCaptions,
    palette,
  } = useSessionApp();

  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder);

  const [speaker, setSpeaker] = useState<"S1" | "S2">("S1");
  const [turnText, setTurnText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      await AudioModule.requestRecordingPermissionsAsync();
      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: true,
      });
    })().catch(() => {});
  }, []);

  if (!activeSession) {
    return (
      <View style={[styles.emptyWrap, { backgroundColor: palette.bg }]}>
        <Ionicons name="mic-off-outline" size={40} color={palette.muted} />
        <Text style={{ color: palette.text, fontWeight: "700", fontSize: 16, marginTop: 10 }}>
          No Active Session
        </Text>
        <Text style={{ color: palette.muted, textAlign: "center", marginTop: 4 }}>
          Start a Live Session or run 1-Click Replay from the Sessions tab.
        </Text>
      </View>
    );
  }

  const toggleMic = async () => {
    setError(null);
    try {
      if (recorderState.isRecording) {
        await recorder.stop();
        Alert.alert(
          "Audio Captured",
          "Captured audio segment saved locally. Use Quick Bilingual Turn or Web AudioWorklet for live Speechmatics streaming."
        );
        return;
      }
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!perm.granted) {
        Alert.alert("Microphone Permission", "Please enable microphone access.");
        return;
      }
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Microphone capture failed.");
    }
  };

  const handleScanEvidence = async () => {
    setError(null);
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        const lib = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ["images"],
          quality: 0.85,
        });
        if (!lib.canceled && lib.assets[0]) {
          setBusy(true);
          try {
            const updated = await mobileApi.uploadEvidenceUri(
              apiUrl,
              activeSession.session_id,
              lib.assets[0].uri
            );
            setActiveSession(updated);
          } finally {
            setBusy(false);
          }
        }
        return;
      }
      const shot = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        quality: 0.85,
      });
      if (!shot.canceled && shot.assets[0]) {
        setBusy(true);
        try {
          const updated = await mobileApi.uploadEvidenceUri(
            apiUrl,
            activeSession.session_id,
            shot.assets[0].uri
          );
          setActiveSession(updated);
        } finally {
          setBusy(false);
        }
      }
    } catch (e) {
      setBusy(false);
      setError(e instanceof Error ? e.message : "Failed to scan document.");
    }
  };

  const handleScanSample = async () => {
    setBusy(true);
    setError(null);
    try {
      const updated = await mobileApi.runSampleVlm(apiUrl, activeSession.session_id);
      setActiveSession(updated);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to run sample document VLM scan.");
    } finally {
      setBusy(false);
    }
  };

  const handleSendTurn = async () => {
    if (!turnText.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await mobileApi.addTurn(
        apiUrl,
        activeSession.session_id,
        speaker,
        turnText.trim()
      );
      setActiveSession(updated);
      setTurnText("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to submit turn.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: palette.bg }]}
      contentContainerStyle={styles.content}
    >
      {/* Sync & Deaf Captions Controls */}
      <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text style={{ color: palette.text, fontWeight: "700", fontSize: 15 }}>
              {activeSession.title}
            </Text>
            <Text style={{ color: palette.muted, fontSize: 12 }}>
              {activeSession.session_id} · WS {wsConnected ? `SYNCED (#${activeSession.latest_seq})` : "CONNECTING"}
            </Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={{ color: palette.muted, fontSize: 10 }}>Deaf Large Captions</Text>
            <Switch value={largeCaptions} onValueChange={setLargeCaptions} />
          </View>
        </View>

        <View style={styles.actionRow}>
          <Pressable
            onPress={() => void toggleMic()}
            style={[
              styles.actionBtn,
              {
                backgroundColor: recorderState.isRecording ? palette.crimson : palette.sky,
              },
            ]}
          >
            <Ionicons
              name={recorderState.isRecording ? "stop-circle" : "mic"}
              size={20}
              color="#090E1A"
            />
            <Text style={styles.actionBtnText}>
              {recorderState.isRecording ? "Stop Mic" : "Record Mic"}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => void handleScanEvidence()}
            style={[styles.actionBtn, { backgroundColor: palette.accent }]}
          >
            <Ionicons name="camera" size={20} color={palette.accentText} />
            <Text style={[styles.actionBtnText, { color: palette.accentText }]}>
              Scan Document / Photo
            </Text>
          </Pressable>
        </View>

        <Pressable
          onPress={() => void handleScanSample()}
          style={[
            styles.sampleBtn,
            { backgroundColor: palette.elevated, borderColor: palette.border },
          ]}
        >
          <Ionicons name="document-text-outline" size={18} color={palette.accent} />
          <Text style={{ color: palette.text, fontWeight: "700", fontSize: 13 }}>
            Scan Sample PNG
          </Text>
        </Pressable>
      </View>

      {error && (
        <View style={[styles.errorBox, { borderColor: palette.crimson }]}>
          <Text style={{ color: palette.crimson, fontSize: 13, fontWeight: "600" }}>{error}</Text>
        </View>
      )}

      {busy && <ActivityIndicator color={palette.accent} style={{ marginVertical: 6 }} />}

      {/* Visual Contradiction / Hard Veto Radar */}
      {activeSession.alerts.map((alert) => {
        const followUpRtl = hasUrduScript(alert.follow_up_ur);
        return (
          <View
            key={alert.alert_id}
            style={[
              styles.alertBox,
              {
                borderColor: alert.hard_veto ? palette.crimson : palette.accent,
                backgroundColor: alert.hard_veto
                  ? "rgba(239,68,68,0.14)"
                  : "rgba(245,158,11,0.12)",
              },
            ]}
          >
            <Text
              style={{
                color: alert.hard_veto ? palette.crimson : palette.accent,
                fontWeight: "800",
                fontSize: 13,
              }}
            >
              {alert.hard_veto ? "HARD VETO: " : "WARNING: "}
              {alert.title}
            </Text>
            <Text style={{ color: palette.text, fontSize: 12, marginTop: 4, lineHeight: 18 }}>
              {alert.detail}
            </Text>
            {Boolean(alert.follow_up_ur) && (
              <Text
                style={[
                  {
                    color: palette.accent,
                    fontSize: 13,
                    marginTop: 6,
                    lineHeight: followUpRtl ? 26 : 19,
                  },
                  followUpRtl ? styles.rtlText : null,
                ]}
              >
                {alert.follow_up_ur}
              </Text>
            )}
          </View>
        );
      })}

      {/* Live Speaker-Colored Bilingual Captions */}
      <Text style={[styles.sectionTitle, { color: palette.text }]}>
        Live Diarized Captions ({activeSession.turns.length})
      </Text>
      {activeSession.turns.map((turn) => {
        const isS1 = turn.speaker === "S1";
        const isUrduTurn = hasUrduScript(turn.redacted_text);
        return (
          <View
            key={turn.turn_id}
            style={[
              styles.captionCard,
              {
                backgroundColor: palette.card,
                borderColor: isS1 ? palette.sky : palette.accent,
              },
            ]}
          >
            <Text style={{ color: isS1 ? palette.sky : palette.accent, fontWeight: "700", fontSize: 12 }}>
              {turn.speaker} · {turn.role_label}
            </Text>
            <Text
              style={[
                {
                  color: palette.text,
                  fontSize: largeCaptions ? 18 : 14,
                  fontWeight: largeCaptions ? "600" : "400",
                  lineHeight: isUrduTurn
                    ? largeCaptions
                      ? 34
                      : 26
                    : largeCaptions
                      ? 26
                      : 20,
                  marginTop: 4,
                },
                isUrduTurn ? styles.rtlText : null,
              ]}
            >
              {turn.redacted_text}
            </Text>
            {Boolean(turn.translated_en) && (
              <Text
                style={{
                  color: palette.muted,
                  fontSize: largeCaptions ? 14 : 12,
                  lineHeight: largeCaptions ? 20 : 18,
                  marginTop: 6,
                }}
              >
                EN: {turn.translated_en}
              </Text>
            )}
          </View>
        );
      })}

      {/* Quick Bilingual Input */}
      <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
        <View style={styles.speakerRow}>
          {(["S1", "S2"] as const).map((sp) => (
            <Pressable
              key={sp}
              onPress={() => setSpeaker(sp)}
              style={[
                styles.speakerPill,
                {
                  backgroundColor: speaker === sp ? palette.accent : palette.elevated,
                },
              ]}
            >
              <Text style={{ color: speaker === sp ? palette.accentText : palette.text, fontWeight: "700" }}>
                {sp}
              </Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.inputRow}>
          <TextInput
            value={turnText}
            onChangeText={setTurnText}
            placeholder="Speak or type Urdu/English..."
            placeholderTextColor={palette.muted}
            style={[
              styles.input,
              { backgroundColor: palette.bg, borderColor: palette.border, color: palette.text },
            ]}
          />
          <Pressable
            onPress={() => void handleSendTurn()}
            style={[styles.sendBtn, { backgroundColor: palette.accent }]}
          >
            <Ionicons name="send" size={18} color={palette.accentText} />
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, gap: 10, paddingBottom: 40 },
  emptyWrap: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  card: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 10 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  actionRow: { flexDirection: "row", gap: 10 },
  actionBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 12,
    minHeight: 48,
  },
  actionBtnText: { fontWeight: "700", fontSize: 13, color: "#090E1A" },
  sampleBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    minHeight: 44,
  },
  errorBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    backgroundColor: "rgba(239,68,68,0.12)",
  },
  alertBox: { borderRadius: 14, borderWidth: 1.5, padding: 12 },
  rtlText: { textAlign: "right", writingDirection: "rtl" },
  sectionTitle: { fontSize: 15, fontWeight: "700", marginTop: 4 },
  captionCard: { borderRadius: 14, borderWidth: 1.2, padding: 12 },
  speakerRow: { flexDirection: "row", gap: 8 },
  speakerPill: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8 },
  inputRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  input: { flex: 1, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  sendBtn: { padding: 12, borderRadius: 10, minHeight: 44, justifyContent: "center" },
});
