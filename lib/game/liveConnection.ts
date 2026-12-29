import { applyLiveDelta, type ClientMessage, type LiveResult, type LiveSnapshot, type ServerMessage } from "./liveProtocol";

export function liveServerUrl(): string | undefined {
  const value = import.meta.env.VITE_MULTIPLAYER_URL;
  if (!value) return;
  try {
    const url = new URL(value);
    if (url.protocol === "wss:" || (import.meta.env.DEV && url.protocol === "ws:" && ["localhost", "127.0.0.1"].includes(url.hostname))) return url.href;
  } catch { /* an invalid address is unavailable, not a fake online match */ }
}
type Options = {
  url: string; name: string; profileKey: string;
  cosmetics: Extract<ClientMessage, { type: "join" }>["cosmetics"];
  onState: (state: LiveSnapshot, playerId: string) => void;
  onStatus: (status: LiveConnectionStatus) => void;
  onResult: (result: LiveResult) => void;
};
export type LiveConnectionStatus = "CONNECTING" | "MATCHMAKING" | "LIVE" | "RECONNECTING" | "UNAVAILABLE" | "EXPIRED";
export function shouldStartPractice(serverUrl: string | undefined) { return !serverUrl; }
/** Free hosts sleep when idle, so ask the server to wake as soon as the app opens. */
export function wakeLiveServer(serverUrl: string | undefined) {
  if (!serverUrl) return;
  const health = serverUrl.replace(/^ws/, "http").replace(/\/play$/, "/health");
  void fetch(health, { mode: "no-cors", cache: "no-store" }).catch(() => undefined);
}

export function shouldFallbackToPractice(status: LiveConnectionStatus) { return status === "UNAVAILABLE" || status === "EXPIRED"; }
export class LiveConnection {
  private ws?: WebSocket;
  private stopped = false;
  private token?: string;
  private playerId = "";
  private state?: LiveSnapshot;
  private timer?: ReturnType<typeof setTimeout>;
  private watchdog?: ReturnType<typeof setInterval>;
  private attempts = 0;
  private lastMessage = 0;
  private sequence = 0;
  private lastInputAt = 0;
  private terminal = false;
  constructor(private options: Options) {}
  connect() {
    if (this.stopped || this.terminal) return;
    this.options.onStatus(this.token ? "RECONNECTING" : "CONNECTING");
    const ws = new WebSocket(this.options.url); this.ws = ws;
    this.lastMessage = Date.now();
    this.watchdog = setInterval(() => { if (Date.now() - this.lastMessage > 8000) ws.close(); }, 1000);
    ws.onopen = () => this.send({ type: "join", name: this.options.name, cosmetics: this.options.cosmetics,
      profileKey: this.options.profileKey, ...(this.token ? { resume: this.token } : {}) });
    ws.onmessage = event => {
      if (this.stopped || ws !== this.ws) return;
      this.lastMessage = Date.now();
      let message: ServerMessage;
      try { message = JSON.parse(event.data); } catch { ws.close(); return; }
      if (message.type === "ping") { this.send({ type: "pong" }); return; }
      if (message.type === "welcome") { this.token = message.token; this.playerId = message.playerId; this.attempts = 0; }
      if (message.type === "queue") this.options.onStatus("MATCHMAKING");
      if (message.type === "snapshot") this.accept(message.state);
      if (message.type === "delta" && this.state) {
        const state = applyLiveDelta(this.state, message); if (state) this.accept(state);
      }
      if (message.type === "result") this.options.onResult(message.result);
      if (message.type === "error") {
        this.terminal = true;
        this.options.onStatus(message.code === "EXPIRED" ? "EXPIRED" : "UNAVAILABLE");
        ws.close();
      }
    };
    ws.onerror = () => {};
    ws.onclose = () => {
      if (this.watchdog) clearInterval(this.watchdog);
      if (this.stopped || this.terminal || ws !== this.ws) return;
      if (++this.attempts > 5) { this.terminal = true; this.options.onStatus(this.token ? "EXPIRED" : "UNAVAILABLE"); return; }
      this.options.onStatus("RECONNECTING");
      this.timer = setTimeout(() => this.connect(), Math.min(2500, 400 * 2 ** (this.attempts - 1)));
    };
  }
  private accept(state: LiveSnapshot) {
    if (this.state && state.roomId === this.state.roomId && state.tick <= this.state.tick) return;
    this.state = state;
    const own = state.snakes.find(s => s.id === this.playerId);
    this.sequence = Math.max(this.sequence, own?.ack ?? 0);
    this.options.onState(state, this.playerId); this.options.onStatus("LIVE");
  }
  private send(message: ClientMessage) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(message)); }
  input(heading: number, boost: boolean) {
    if (performance.now() - this.lastInputAt < 45 || this.ws?.readyState !== WebSocket.OPEN || !this.state) return;
    this.lastInputAt = performance.now(); this.send({ type: "input", heading, boost, seq: ++this.sequence });
  }
  respawn() { this.send({ type: "respawn" }); }
  close() {
    this.stopped = true; this.send({ type: "leave" }); this.ws?.close(1000);
    if (this.timer) clearTimeout(this.timer);
    if (this.watchdog) clearInterval(this.watchdog);
  }
}