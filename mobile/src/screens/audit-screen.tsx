import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSessionApp } from "../context/session-context";
import { mobileApi } from "../lib/api";
import type { AuditVerifyResult } from "../lib/types";

export function AuditScreen() {
  const { apiUrl, activeSession, events, daylight, setDaylight, palette } = useSessionApp();
  const [verifyRes, setVerifyRes] = useState<AuditVerifyResult | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setVerifyRes(null);
    setError(null);
  }, [activeSession?.session_id]);

  const handleVerify = async () => {
    if (!activeSession) return;
    setVerifying(true);
    setError(null);
    try {
      const res = await mobileApi.verifyAudit(apiUrl, activeSession.session_id);
      setVerifyRes(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to verify SHA-256 audit chain.");
    } finally {
      setVerifying(false);
    }
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: palette.bg }]}
      contentContainerStyle={styles.content}
    >
      <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={{ color: palette.text, fontWeight: "700", fontSize: 15 }}>
              High-Contrast Daylight Mode
            </Text>
            <Text style={{ color: palette.muted, fontSize: 12, marginTop: 2 }}>
              WCAG AAA sunlight readability for elderly &amp; field users
            </Text>
          </View>
          <Switch value={daylight} onValueChange={setDaylight} />
        </View>
      </View>

      {error && (
        <View style={[styles.errorBox, { borderColor: palette.crimson }]}>
          <Text style={{ color: palette.crimson, fontSize: 13, fontWeight: "600" }}>{error}</Text>
        </View>
      )}

      {activeSession ? (
        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <Text style={{ color: palette.text, fontWeight: "700", fontSize: 15 }}>
            SHA-256 Tamper-Evident Audit Chain
          </Text>
          <Text style={{ color: palette.muted, fontSize: 12, marginTop: 4 }}>
            Head: {activeSession.head_hash.slice(0, 28)}...
          </Text>
          <Pressable
            onPress={() => void handleVerify()}
            disabled={verifying}
            style={[styles.verifyBtn, { backgroundColor: palette.emerald }]}
          >
            {verifying ? (
              <ActivityIndicator color="#090E1A" size="small" />
            ) : (
              <>
                <Ionicons name="lock-closed" size={18} color="#090E1A" />
                <Text style={{ color: "#090E1A", fontWeight: "800" }}>Verify Chain Integrity</Text>
              </>
            )}
          </Pressable>

          {verifyRes && (
            <View style={{ marginTop: 10 }}>
              <Text
                style={{
                  color: verifyRes.valid ? palette.emerald : palette.crimson,
                  fontWeight: "800",
                }}
              >
                {verifyRes.valid ? "CHAIN VERIFIED INTACT" : "CHAIN TAMPERED"} ({verifyRes.event_count}{" "}
                events)
              </Text>
              <Text style={{ color: palette.muted, fontSize: 12, marginTop: 2 }}>
                {verifyRes.reason}
              </Text>
            </View>
          )}
        </View>
      ) : (
        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <Text style={{ color: palette.muted, fontSize: 13, textAlign: "center" }}>
            Select or start a session from the Sessions tab to inspect and verify its SHA-256 audit
            chain.
          </Text>
        </View>
      )}

      {events.map((ev) => (
        <View
          key={ev.seq}
          style={[styles.eventCard, { backgroundColor: palette.card, borderColor: palette.border }]}
        >
          <Text style={{ color: palette.accent, fontWeight: "700", fontSize: 12 }}>
            seq #{ev.seq} · {ev.event_type}
          </Text>
          <Text style={{ color: palette.emerald, fontSize: 11, marginTop: 2 }} numberOfLines={1}>
            hash: {ev.event_hash}
          </Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  card: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 8 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  errorBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    backgroundColor: "rgba(239,68,68,0.12)",
  },
  verifyBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
    marginTop: 6,
    minHeight: 48,
  },
  eventCard: { borderRadius: 12, borderWidth: 1, padding: 10 },
});
