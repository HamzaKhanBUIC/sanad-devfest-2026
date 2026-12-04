import React from "react";
import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSessionApp } from "../../src/context/session-context";

export default function TabLayout() {
  const { palette } = useSessionApp();

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: palette.card },
        headerTintColor: palette.text,
        tabBarStyle: {
          backgroundColor: palette.card,
          borderTopColor: palette.border,
        },
        tabBarActiveTintColor: palette.accent,
        tabBarInactiveTintColor: palette.muted,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Sessions",
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="layers" size={size} color={String(color)} />
          ),
        }}
      />
      <Tabs.Screen
        name="live"
        options={{
          title: "Live Field",
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="mic" size={size} color={String(color)} />
          ),
        }}
      />
      <Tabs.Screen
        name="care"
        options={{
          title: "Care Card",
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="accessibility" size={size} color={String(color)} />
          ),
        }}
      />
      <Tabs.Screen
        name="audit"
        options={{
          title: "Audit",
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="shield-checkmark" size={size} color={String(color)} />
          ),
        }}
      />
    </Tabs>
  );
}
