import React, { useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Speech from "expo-speech";
import { Ionicons } from "@expo/vector-icons";
import { useSessionApp } from "../context/session-context";
import { mobileApi } from "../lib/api";
import type { GroundedQaResponse } from "../lib/types";

function mapIconName(icon: string): keyof typeof Ionicons.glyphMap {
  switch (icon) {
    case "sun":
      return "sunny";
    case "moon":
      return "moon";
    case "utensils":
      return "restaurant";
    case "pill":
      return "medkit";
    case "shield-alert":
      return "shield";
    case "banknote":
      return "cash";
    case "wrench":
      return "construct";
    case "file-check":
      return "document-text";
    case "alert-triangle":
      return "warning";
    default:
      return "checkmark-circle";
  }
}

export function CareCardScreen() {
  const { apiUrl, activeSession, setActiveSession, palette } = useSessionApp();
  const [loading, setLoading] = useState(false);
  const [question, setQuestion] = useState("");
  const [qa, setQa] = useState<GroundedQaResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!activeSession) {
    return (
      <View style={[styles.emptyWrap, { backgroundColor: palette.bg }]}>
        <Ionicons name="accessibility-outline" size={40} color={palette.muted} />
        <Text style={{ color: palette.text, fontWeight: "700", fontSize: 16, marginTop: 10 }}>
          No Care Card Active
        </Text>
        <Text style={{ color: palette.muted, textAlign: "center", marginTop: 6, fontSize: 13 }}>
          Start or join a session from the Sessions tab to generate a verified Urdu and English Care
          Card.
        </Text>
      </View>
    );
  }

  const summary = activeSession.accessible_summary;

  const handleSynthesize = async () => {
    setLoading(true);
    setError(null);
    try {
      const card = await mobileApi.synthesizeAccessibility(apiUrl, activeSession.session_id);
      setActiveSession((prev) => (prev ? { ...prev, accessible_summary: card } : prev));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to generate Care Card.");
    } finally {
      setLoading(false);
    }
  };

  const handleSpeakUrdu = async () => {
    if (!summary) return;
    setError(null);
    try {
      Speech.stop();
      let textToSpeak = summary.urdu_script || summary.roman_urdu;
      if (!textToSpeak) {
        const payload = await mobileApi.fetchTtsPayload(apiUrl, activeSession.session_id);
        textToSpeak = payload.text || payload.roman_urdu || summary.english_summary;
      }
      Speech.speak(textToSpeak, {
        language: "ur-PK",
        rate: 0.9,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not play Urdu audio.");
    }
  };

  const handleAsk = async () => {
    if (!question.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await mobileApi.askQa(apiUrl, activeSession.session_id, question.trim());
      setQa(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to answer question.");
    } finally {
      setLoading(false);
    }
  };

  const handleCallHelpline = async (helpline: string) => {
    setError(null);
    const dialNumber = helpline.split("/")[0].replace(/[^0-9+]/g, "");
    if (!dialNumber) {
      setError("Helpline number is not dialable on this device.");
      return;
    }
    try {
      await Linking.openURL(`tel:${dialNumber}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open phone dialer.");
    }
  };

  const handleOpenPortal = async (portalUrl: string) => {
    setError(null);
    try {
      await Linking.openURL(portalUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open official portal.");
    }
  };

  const escalation = summary?.escalation;
  const escalationUrduLines = escalation
    ? [
        ...(escalation.action_ur ? [escalation.action_ur] : []),
        ...(escalation.steps_ur || []),
      ]
    : [];
  const escalationEnglishLines = escalation
    ? [
        ...(escalation.action_en ? [escalation.action_en] : []),
        ...(escalation.steps_en || []),
      ]
    : [];

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: palette.bg }]}
      contentContainerStyle={styles.content}
    >
      <View style={styles.btnRow}>
        <Pressable
          onPress={() => void handleSynthesize()}
          style={[styles.bigBtn, { backgroundColor: palette.elevated }]}
        >
          <Ionicons name="refresh" size={20} color={palette.text} />
          <Text style={{ color: palette.text, fontWeight: "700" }}>Generate Card</Text>
        </Pressable>

        <Pressable
          onPress={() => void handleSpeakUrdu()}
          style={[styles.bigBtn, { backgroundColor: palette.accent }]}
        >
          <Ionicons name="volume-high" size={22} color={palette.accentText} />
          <Text style={{ color: palette.accentText, fontWeight: "800" }}>Play Urdu Audio</Text>
        </Pressable>
      </View>

      {error && (
        <View style={[styles.errorBox, { borderColor: palette.crimson }]}>
          <Text style={{ color: palette.crimson, fontSize: 13, fontWeight: "600" }}>{error}</Text>
        </View>
      )}

      {loading && <ActivityIndicator color={palette.accent} />}

      {summary ? (
        <>
          <View style={[styles.summaryBox, { backgroundColor: palette.card, borderColor: palette.accent }]}>
            {summary.critic_passed !== undefined && (
              <Text
                style={{
                  color: summary.critic_passed ? palette.emerald : palette.crimson,
                  fontSize: 11,
                  fontWeight: "700",
                  marginBottom: 6,
                }}
              >
                {summary.critic_passed
                  ? "GROUNDING CRITIC VERIFIED"
                  : "NEEDS OFFICER / DOCTOR REVIEW"}
                {summary.critic_loops ? ` · ${summary.critic_loops} pass` : ""}
              </Text>
            )}
            <Text style={[styles.urduMain, { color: palette.text }]}>{summary.urdu_script}</Text>
            <Text style={{ color: palette.accent, fontWeight: "600", marginTop: 8, lineHeight: 20 }}>
              {summary.roman_urdu}
            </Text>
            <Text style={{ color: palette.muted, fontSize: 12, marginTop: 6, lineHeight: 18 }}>
              {summary.english_summary}
            </Text>
          </View>

          {escalation && (
            <View
              style={[
                styles.summaryBox,
                { backgroundColor: palette.card, borderColor: palette.emerald },
              ]}
            >
              <Text style={{ color: palette.muted, fontSize: 11, fontWeight: "700" }}>
                OFFICIAL PAKISTAN ESCALATION &amp; HELPLINE
              </Text>
              <Text style={{ color: palette.text, fontWeight: "800", fontSize: 16, marginTop: 4 }}>
                {escalation.authority}
              </Text>

              <View style={[styles.btnRow, { marginTop: 10 }]}>
                {Boolean(escalation.helpline) && (
                  <Pressable
                    onPress={() => void handleCallHelpline(escalation.helpline)}
                    style={[styles.helplineBtn, { backgroundColor: palette.emerald }]}
                  >
                    <Ionicons name="call" size={18} color="#090E1A" />
                    <Text style={{ color: "#090E1A", fontWeight: "800", fontSize: 13 }}>
                      Call {escalation.helpline}
                    </Text>
                  </Pressable>
                )}

                {Boolean(escalation.portal_url) && (
                  <Pressable
                    onPress={() => void handleOpenPortal(escalation.portal_url || "")}
                    style={[
                      styles.portalBtn,
                      { backgroundColor: palette.elevated, borderColor: palette.border },
                    ]}
                  >
                    <Ionicons name="open-outline" size={18} color={palette.text} />
                    <Text style={{ color: palette.text, fontWeight: "700", fontSize: 13 }}>
                      Official Portal
                    </Text>
                  </Pressable>
                )}
              </View>

              {escalationUrduLines.length > 0 && (
                <View style={{ marginTop: 10, gap: 4 }}>
                  {escalationUrduLines.map((line, idx) => (
                    <Text
                      key={`esc-ur-${idx}`}
                      style={[styles.urduBody, { color: palette.text }]}
                    >
                      {line}
                    </Text>
                  ))}
                </View>
              )}

              {escalationEnglishLines.length > 0 && (
                <View style={{ marginTop: 6, gap: 3 }}>
                  {escalationEnglishLines.map((line, idx) => (
                    <Text
                      key={`esc-en-${idx}`}
                      style={{ color: palette.muted, fontSize: 12, lineHeight: 18 }}
                    >
                      - {line}
                    </Text>
                  ))}
                </View>
              )}
            </View>
          )}

          <View style={styles.grid}>
            {summary.cards.map((item, idx) => {
              const color =
                item.severity === "critical"
                  ? palette.crimson
                  : item.severity === "warning"
                    ? palette.accent
                    : palette.emerald;
              return (
                <View
                  key={`${item.label_en}-${idx}`}
                  style={[styles.pictorialTile, { backgroundColor: palette.card, borderColor: color }]}
                >
                  <Ionicons name={mapIconName(item.icon)} size={32} color={color} />
                  <Text style={{ color: palette.text, fontWeight: "800", fontSize: 13, marginTop: 6 }}>
                    {item.label_en}
                  </Text>
                  <Text style={[styles.urduTileLabel, { color }]}>{item.label_ur}</Text>
                  <Text style={{ color: palette.muted, fontSize: 12, marginTop: 6, lineHeight: 18 }}>
                    {item.detail}
                  </Text>
                </View>
              );
            })}
          </View>
        </>
      ) : (
        <View style={[styles.summaryBox, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <Text style={{ color: palette.muted, textAlign: "center", lineHeight: 20 }}>
            Tap &quot;Generate Card&quot; to build high-contrast pictorial cards &amp; Urdu voice
            instructions.
          </Text>
        </View>
      )}

      {/* Grounded Urdu Q&A */}
      <View style={[styles.summaryBox, { backgroundColor: palette.card, borderColor: palette.border }]}>
        <Text style={{ color: palette.text, fontWeight: "700", marginBottom: 8 }}>
          Grounded Urdu / English Q&amp;A
        </Text>
        <View style={styles.qaRow}>
          <TextInput
            value={question}
            onChangeText={setQuestion}
            placeholder="Ask a safety or policy question..."
            placeholderTextColor={palette.muted}
            style={[
              styles.input,
              { backgroundColor: palette.bg, borderColor: palette.border, color: palette.text },
            ]}
          />
          <Pressable
            onPress={() => void handleAsk()}
            style={[styles.askBtn, { backgroundColor: palette.sky }]}
          >
            <Text style={{ color: "#090E1A", fontWeight: "700" }}>Ask</Text>
          </Pressable>
        </View>
        {qa && (
          <View style={{ marginTop: 10 }}>
            <Text style={{ color: qa.grounded ? palette.emerald : palette.crimson, fontWeight: "700" }}>
              {qa.grounded ? "GROUNDED ANSWER" : "Needs Officer / Doctor Review"}
            </Text>
            <Text style={[styles.urduBody, { color: palette.text, marginTop: 6 }]}>
              {qa.answer_ur}
            </Text>
            <Text style={{ color: palette.accent, fontSize: 12, marginTop: 6, lineHeight: 18 }}>
              {qa.answer_roman_ur}
            </Text>
            <Text style={{ color: palette.muted, fontSize: 12, marginTop: 4, lineHeight: 18 }}>
              {qa.answer_en}
            </Text>
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  emptyWrap: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  btnRow: { flexDirection: "row", gap: 10 },
  bigBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 52,
    borderRadius: 14,
  },
  helplineBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  portalBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 48,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  errorBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    backgroundColor: "rgba(239,68,68,0.12)",
  },
  summaryBox: { borderRadius: 16, borderWidth: 1.5, padding: 14 },
  urduMain: {
    fontSize: 18,
    fontWeight: "700",
    textAlign: "right",
    writingDirection: "rtl",
    lineHeight: 34,
  },
  urduTileLabel: {
    fontWeight: "700",
    fontSize: 15,
    marginTop: 4,
    lineHeight: 28,
    textAlign: "right",
    writingDirection: "rtl",
  },
  urduBody: {
    fontSize: 15,
    lineHeight: 28,
    textAlign: "right",
    writingDirection: "rtl",
  },
  grid: { gap: 10 },
  pictorialTile: { borderRadius: 16, borderWidth: 1.5, padding: 16 },
  qaRow: { flexDirection: "row", gap: 8 },
  input: { flex: 1, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
  askBtn: { paddingHorizontal: 16, borderRadius: 10, justifyContent: "center", minHeight: 44 },
});
