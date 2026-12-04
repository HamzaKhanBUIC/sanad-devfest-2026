function downsampleBuffer(
  buffer: Float32Array,
  inputRate: number,
  targetRate: number
): Int16Array {
  if (inputRate === targetRate) {
    const out = new Int16Array(buffer.length);
    for (let i = 0; i < buffer.length; i += 1) {
      const s = Math.max(-1, Math.min(1, buffer[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }
  const ratio = inputRate / targetRate;
  const newLength = Math.max(1, Math.round(buffer.length / ratio));
  const result = new Int16Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i += 1) {
      accum += buffer[i];
      count += 1;
    }
    const avg = count > 0 ? accum / count : 0;
    const clamped = Math.max(-1, Math.min(1, avg));
    result[offsetResult] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    offsetResult += 1;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

const SPEECH_RMS_THRESHOLD = 0.022;
const ONSET_FRAMES = 2;
const HANGOVER_MS = 1200;
const SILENCE_FLUSH_MS = 650;
const IDLE_KEEPALIVE_MS = 8000;
const LEVEL_THROTTLE_MS = 120;

export class PcmAudioStreamer {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private silentGain: GainNode | null = null;
  private ws: WebSocket | null = null;
  private closedByUser = false;

  private cleanupAudio(): void {
    if (this.processor) {
      this.processor.onaudioprocess = null;
      this.processor.disconnect();
      this.processor = null;
    }
    if (this.silentGain) {
      this.silentGain.disconnect();
      this.silentGain = null;
    }
    if (this.source) {
      this.source.disconnect();
      this.source = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }

  async start(
    wsUrl: string,
    onLevel: (level: number) => void,
    onPartial: (text: string) => void,
    onStatus: (status: string) => void
  ): Promise<void> {
    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      throw new Error("Microphone capture is unavailable in this browser context.");
    }

    this.closedByUser = false;
    const ws = new WebSocket(wsUrl);
    ws.binaryType = "arraybuffer";
    this.ws = ws;

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        const eventType = String(msg.event_type || msg.type || "");
        if (eventType === "partial_transcript") {
          const payload = (msg.payload as Record<string, unknown> | undefined) ?? msg;
          const text = payload.text ?? payload.transcript ?? "";
          if (typeof text === "string") {
            onPartial(text);
          }
        } else if (eventType === "rt_status") {
          const status = String(msg.status || "connected");
          const message = typeof msg.message === "string" && msg.message ? msg.message : "";
          const lang =
            typeof msg.language === "string" && msg.language
              ? ` (${msg.language.toUpperCase()})`
              : "";
          if (status === "speechmatics_connected") {
            const vocab =
              typeof msg.vocab_count === "number" ? `, ${msg.vocab_count} vocab terms` : "";
            onStatus(`connected: Speechmatics RT live${lang}${vocab}`);
          } else if (status === "text_fallback_ready") {
            onStatus(
              `fallback: ${message || "Text-turn mode ready (Speechmatics RT key not set)"}`
            );
          } else if (status === "error" || status === "disconnected" || status === "closed") {
            onStatus(`error: ${message || status}`);
          } else {
            onStatus(message ? `${status}: ${message}` : status);
          }
        } else if (eventType === "turn_processed") {
          onPartial("");
        }
      } catch {
        // Ignore non-JSON frames
      }
    };

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      ws.onopen = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      ws.onerror = () => {
        if (settled) return;
        settled = true;
        reject(new Error("Audio WebSocket failed to connect"));
      };
      ws.onclose = (ev) => {
        if (settled) return;
        settled = true;
        const reason = ev.reason ? `: ${ev.reason}` : "";
        reject(new Error(`Audio WebSocket closed before streaming${reason}`));
      };
    });

    ws.onerror = () => {
      if (this.closedByUser) return;
      this.cleanupAudio();
      onLevel(0);
      onStatus("error: Audio WebSocket error, microphone stopped.");
    };

    ws.onclose = (ev) => {
      if (this.closedByUser) return;
      this.cleanupAudio();
      if (this.ws === ws) {
        this.ws = null;
      }
      onLevel(0);
      const reason = ev.reason ? ` (${ev.reason})` : "";
      onStatus(`closed: Audio stream disconnected${reason}`);
    };

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: false,
        },
      });
      // Use native hardware sample rate and downsample cleanly to Speechmatics 16kHz PCM_S16LE
      this.ctx = new AudioContext();
      const hardwareRate = this.ctx.sampleRate || 48000;
      this.source = this.ctx.createMediaStreamSource(this.stream);
      this.processor = this.ctx.createScriptProcessor(4096, 1, 1);
      // Route through a zero-gain node so browser capture never feeds back into speakers
      this.silentGain = this.ctx.createGain();
      this.silentGain.gain.value = 0;

      let lastSpeechMs = 0;
      let consecutiveSpeech = 0;
      let wasInSpeech = false;
      let silenceFlushUntilMs = 0;
      let lastKeepaliveMs = performance.now();
      let stalePartialCleared = true;
      let lastLevelEmitMs = 0;
      let lastEmittedLevel = -1;

      this.processor.onaudioprocess = (e) => {
        const input = e.inputBuffer.getChannelData(0);
        let sum = 0;
        for (let i = 0; i < input.length; i += 1) {
          sum += input[i] * input[i];
        }
        const rms = Math.sqrt(sum / Math.max(1, input.length));
        const now = performance.now();
        const scaledLevel = rms >= SPEECH_RMS_THRESHOLD ? Math.min(1, rms * 4) : 0;

        if (
          now - lastLevelEmitMs >= LEVEL_THROTTLE_MS &&
          (Math.abs(scaledLevel - lastEmittedLevel) >= 0.02 ||
            (scaledLevel === 0 && lastEmittedLevel > 0))
        ) {
          lastLevelEmitMs = now;
          lastEmittedLevel = scaledLevel;
          onLevel(scaledLevel);
        }

        if (rms >= SPEECH_RMS_THRESHOLD) {
          consecutiveSpeech += 1;
          if (consecutiveSpeech >= ONSET_FRAMES) {
            lastSpeechMs = now;
            wasInSpeech = true;
            stalePartialCleared = false;
          }
        } else {
          consecutiveSpeech = 0;
        }

        const inSpeechWindow = wasInSpeech && now - lastSpeechMs <= HANGOVER_MS;
        if (wasInSpeech && !inSpeechWindow) {
          wasInSpeech = false;
          silenceFlushUntilMs = now + SILENCE_FLUSH_MS;
        }

        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          if (inSpeechWindow) {
            const pcm16 = downsampleBuffer(input, hardwareRate, 16000);
            this.ws.send(pcm16.buffer);
            lastKeepaliveMs = now;
          } else if (now <= silenceFlushUntilMs) {
            const silenceLen = Math.max(1, Math.round((input.length * 16000) / hardwareRate));
            this.ws.send(new Int16Array(silenceLen).buffer);
            lastKeepaliveMs = now;
          } else {
            if (!stalePartialCleared && now >= silenceFlushUntilMs + 1500) {
              stalePartialCleared = true;
              onPartial("");
            }
            if (now - lastKeepaliveMs >= IDLE_KEEPALIVE_MS) {
              this.ws.send("ping");
              lastKeepaliveMs = now;
            }
          }
        }
      };

      this.source.connect(this.processor);
      this.processor.connect(this.silentGain);
      this.silentGain.connect(this.ctx.destination);
    } catch (err) {
      this.stop();
      throw err;
    }
  }

  sendTextTurn(speaker: string, text: string): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: "text_turn",
          speaker,
          text,
          start_ms: 0,
          end_ms: 2500,
        })
      );
    }
  }

  stop(): void {
    this.closedByUser = true;
    this.cleanupAudio();
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onerror = null;
      this.ws.onclose = null;
      if (
        this.ws.readyState === WebSocket.OPEN ||
        this.ws.readyState === WebSocket.CONNECTING
      ) {
        this.ws.close();
      }
      this.ws = null;
    }
  }
}
