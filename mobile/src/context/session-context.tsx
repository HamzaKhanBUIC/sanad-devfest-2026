import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { DEFAULT_API_URL, mobileApi, toWsUrl } from "../lib/api";
import type { AuditEvent, BrandConfig, PackSummary, SessionRecord } from "../lib/types";
import { DAYLIGHT_PALETTE, OBSIDIAN_PALETTE, type MobilePalette } from "../theme";

interface SessionContextValue {
  apiUrl: string;
  setApiUrl: (url: string) => void;
  brand: BrandConfig | null;
  packs: PackSummary[];
  sessions: SessionRecord[];
  activeSession: SessionRecord | null;
  events: AuditEvent[];
  wsConnected: boolean;
  daylight: boolean;
  setDaylight: (v: boolean) => void;
  largeCaptions: boolean;
  setLargeCaptions: (v: boolean) => void;
  palette: MobilePalette;
  refreshHome: () => Promise<void>;
  selectSession: (sessionId: string) => Promise<void>;
  setActiveSession: React.Dispatch<React.SetStateAction<SessionRecord | null>>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [apiUrl, setApiUrl] = useState(DEFAULT_API_URL);
  const [brand, setBrand] = useState<BrandConfig | null>(null);
  const [packs, setPacks] = useState<PackSummary[]>([]);
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [activeSession, setActiveSession] = useState<SessionRecord | null>(null);
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [daylight, setDaylight] = useState(false);
  const [largeCaptions, setLargeCaptions] = useState(true);
  const latestSeqRef = useRef(0);

  const refreshHome = useCallback(async () => {
    const [b, p, s] = await Promise.all([
      mobileApi.getBrand(apiUrl),
      mobileApi.listPacks(apiUrl),
      mobileApi.listSessions(apiUrl),
    ]);
    setBrand(b);
    setPacks(p);
    setSessions(s);
  }, [apiUrl]);

  const selectSession = useCallback(
    async (sessionId: string) => {
      const [sess, evs] = await Promise.all([
        mobileApi.getSession(apiUrl, sessionId),
        mobileApi.getEvents(apiUrl, sessionId, 0),
      ]);
      latestSeqRef.current = sess.latest_seq;
      setActiveSession(sess);
      setEvents(evs);
    },
    [apiUrl]
  );

  useEffect(() => {
    refreshHome().catch(() => {});
  }, [refreshHome]);

  const activeSessionId = activeSession?.session_id;
  useEffect(() => {
    if (!activeSessionId) return;
    let closed = false;
    let retryMs = 1000;
    let ws: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (closed) return;
      const url = `${toWsUrl(apiUrl)}/ws/sessions/${activeSessionId}/events?after_seq=${latestSeqRef.current}`;
      ws = new WebSocket(url);

      ws.onopen = () => {
        setWsConnected(true);
        retryMs = 1000;
      };
      ws.onmessage = (msg) => {
        try {
          const ev = JSON.parse(String(msg.data)) as AuditEvent;
          if (ev.seq && ev.seq > latestSeqRef.current) {
            latestSeqRef.current = ev.seq;
            setEvents((prev) =>
              prev.some((item) => item.seq === ev.seq) ? prev : [...prev, ev]
            );
            void mobileApi
              .getSession(apiUrl, activeSessionId)
              .then(setActiveSession)
              .catch(() => {});
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        setWsConnected(false);
        if (!closed) {
          timer = setTimeout(connect, retryMs);
          retryMs = Math.min(8000, retryMs * 2);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (timer) clearTimeout(timer);
      if (ws) ws.close();
    };
  }, [apiUrl, activeSessionId]);

  return (
    <SessionContext.Provider
      value={{
        apiUrl,
        setApiUrl,
        brand,
        packs,
        sessions,
        activeSession,
        events,
        wsConnected,
        daylight,
        setDaylight,
        largeCaptions,
        setLargeCaptions,
        palette: daylight ? DAYLIGHT_PALETTE : OBSIDIAN_PALETTE,
        refreshHome,
        selectSession,
        setActiveSession,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSessionApp(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSessionApp must be used inside SessionProvider");
  return ctx;
}
