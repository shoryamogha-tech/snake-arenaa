// Separate persistent Bun process; never import this module from the web app.
import { createServer } from "node:http";
import { randomBytes, randomUUID, createHmac } from "node:crypto";
import { mkdirSync } from "node:fs";
import { Database } from "bun:sqlite";
import { WebSocketServer, WebSocket } from "ws";
import { LiveWorld } from "../src/lib/game/liveEngine";
import { LIVE_RULES, clientMessageSchema, type ClientMessage, type LiveResult, type ServerMessage } from "../src/lib/game/liveProtocol";
import { matchReward } from "../src/lib/economy";

const port = Number(process.env.PORT ?? 9090);
const production = process.env.NODE_ENV === "production";
const origins = new Set((process.env.ALLOWED_ORIGINS ?? "http://localhost:8080").split(",").map(s => s.trim()));
const signingKey = process.env.RESULT_SIGNING_KEY;
if (production && (!signingKey || signingKey.length < 32 || !process.env.ALLOWED_ORIGINS)) throw new Error("Configure ALLOWED_ORIGINS and a private RESULT_SIGNING_KEY of at least 32 characters.");
const receiptKey = signingKey ?? randomBytes(32).toString("hex");
const dataDirectory = process.env.DATA_DIR ?? "/tmp/snakearena-live";
mkdirSync(dataDirectory, { recursive: true });
const db = new Database(`${dataDirectory}/results.sqlite`, { create: true });
db.exec("PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS results (id TEXT PRIMARY KEY, profile_key TEXT NOT NULL, payload TEXT NOT NULL, receipt TEXT NOT NULL, created_at INTEGER NOT NULL)");
type Session = { token: string; id: string; profileKey: string; name: string; cosmetics: Extract<ClientMessage, { type: "join" }>["cosmetics"]; ws?: WebSocket; room?: LiveWorld; deadline: number; lastSeen: number; disconnectedAt?: number; messages: number; windowAt: number; lastRespawn: number; result?: LiveResult };
const sessions = new Map<string, Session>();
const rooms = new Map<string, { world: LiveWorld; vacantSince?: number }>();
const ipCounts = new Map<string, number>();
const maxRooms = Number(process.env.MAX_ROOMS ?? 40);
let draining = false;
function send(ws: WebSocket | undefined, message: ServerMessage) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  // A slow connection must not accumulate increasingly obsolete snapshots.
  if (ws.bufferedAmount > 512000) { ws.close(1013, "Connection too slow"); return; }
  ws.send(JSON.stringify(message));
}
function detach(s: Session) {
  if (s.room) { s.room.remove(s.id); s.room.fillBots(); }
  sessions.delete(s.token); s.ws = undefined;
}
function enter(s: Session, world: LiveWorld) {
  s.room = world;
  world.spawn({ id: s.id, name: s.name, bot: false, ...s.cosmetics });
  world.fillBots();
  send(s.ws, { type: "snapshot", state: world.snapshot() });
}
function matchmake(now: number) {
  const waiting = [...sessions.values()].filter(s => !s.room && s.ws?.readyState === WebSocket.OPEN);
  // Existing live arenas take humans immediately and release a bot first.
  for (const s of waiting) {
    const available = [...rooms.values()].find(r => [...r.world.snakes.values()].filter(p => !p.bot).length < LIVE_RULES.capacity);
    if (available) enter(s, available.world);
  }
  const queue = waiting.filter(s => !s.room);
  while (queue.length && (queue.length >= LIVE_RULES.minimumPlayers || now >= queue[0].deadline)) {
    if (rooms.size >= maxRooms) break;
    const world = new LiveWorld(randomUUID()); rooms.set(world.roomId, { world });
    for (const s of queue.splice(0, LIVE_RULES.capacity)) enter(s, world);
  }
  for (const s of queue) if (now - s.deadline > 10000) { send(s.ws, { type: "error", code: "FULL" }); s.ws?.close(1013); detach(s); }
}
function resultFor(s: Session, death: LiveWorld["deaths"][number]): LiveResult {
  const id = `${s.room?.roomId}:${s.id}:${death.generation}`;
  const payload = { id, profileKey: s.profileKey, score: death.score, kills: death.kills, length: death.length,
    coins: matchReward(death.score, death.kills), xp: Math.floor(death.score / 10) + death.kills * 40, createdAt: Date.now() };
  const serialized = JSON.stringify(payload);
  const receipt = `${Buffer.from(serialized).toString("base64url")}.${createHmac("sha256", receiptKey).update(serialized).digest("base64url")}`;
  db.query("INSERT OR IGNORE INTO results VALUES (?, ?, ?, ?, ?)").run(id, s.profileKey, serialized, receipt, payload.createdAt);
  return { id, receipt, score: death.score, kills: death.kills, length: death.length, coins: payload.coins, xp: payload.xp };
}

/** Identifies which copy answered when several run behind a load balancer. */
const INSTANCE_ID = process.env.INSTANCE_ID || randomUUID().slice(0, 8);
const http = createServer((req, res) => {
  if (req.url === "/health") { res.writeHead(draining ? 503 : 200, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify({ ready: !draining, instance: INSTANCE_ID })); }
  else { res.writeHead(404); res.end(); }
});
const wss = new WebSocketServer({ noServer: true, maxPayload: 2048, perMessageDeflate: false });
http.on("upgrade", (req, socket, head) => {
  const origin = req.headers.origin;
  // Behind a host's proxy every socket has the proxy's address, so read the forwarded one.
  const forwarded = process.env.TRUST_PROXY === "1" ? String(req.headers["x-forwarded-for"] ?? "").split(",")[0]!.trim() : "";
  const ip = forwarded || req.socket.remoteAddress || "unknown";
  if (draining || req.url !== "/play" || !origin || !origins.has(origin) || (ipCounts.get(ip) ?? 0) >= 20 || sessions.size >= maxRooms * LIVE_RULES.capacity + 24) {
    socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n"); socket.destroy(); return;
  }
  ipCounts.set(ip, (ipCounts.get(ip) ?? 0) + 1);
  wss.handleUpgrade(req, socket, head, ws => {
    let s: Session | undefined;
    const openedAt = Date.now();
    const joinTimer = setTimeout(() => { if (!s) ws.close(1008, "Join timeout"); }, 5000);
    ws.on("message", raw => {
      const now = Date.now();
      let parsed: ReturnType<typeof clientMessageSchema.safeParse>;
      try { parsed = clientMessageSchema.safeParse(JSON.parse(raw.toString())); } catch { ws.close(1008, "Invalid message"); return; }
      if (!parsed.success) { ws.close(1008, "Invalid message"); return; }
      const message = parsed.data;
      if (message.type === "join") {
        if (s) { ws.close(1008, "Already joined"); return; }
        if (message.resume) {
          const existing = sessions.get(message.resume);
          if (!existing || existing.profileKey !== message.profileKey || (existing.disconnectedAt && now - existing.disconnectedAt > LIVE_RULES.reconnectMs)) {
            send(ws, { type: "error", code: "EXPIRED" }); ws.close(1008); return;
          }
          existing.ws?.close(4001, "Session resumed"); s = existing; s.ws = ws; s.disconnectedAt = undefined; s.lastSeen = now;
          const snake = s.room?.snakes.get(s.id); if (snake) snake.connected = true;
        } else {
          // One active public snake per profile; this also stops duplicate tabs.
          if ([...sessions.values()].some(p => p.profileKey === message.profileKey)) { send(ws, { type: "error", code: "INVALID" }); ws.close(1008); return; }
          s = { token: randomBytes(32).toString("hex"), id: randomUUID(), profileKey: message.profileKey, name: message.name,
            cosmetics: message.cosmetics, ws, deadline: now + LIVE_RULES.queueTimeoutMs, lastSeen: now, messages: 0, windowAt: now, lastRespawn: 0 };
          sessions.set(s.token, s);
        }
        clearTimeout(joinTimer);
        send(ws, { type: "welcome", token: s.token, playerId: s.id });
        if (s.room) { send(ws, { type: "snapshot", state: s.room.snapshot() }); if (s.result) send(ws, { type: "result", result: s.result }); }
        else { send(ws, { type: "queue", deadline: s.deadline }); matchmake(now); }
        return;
      }
      if (!s || s.ws !== ws) { ws.close(1008); return; }
      if (now - s.windowAt >= 1000) { s.messages = 0; s.windowAt = now; }
      if (++s.messages > 50) { ws.close(1008, "Rate limit"); return; }
      s.lastSeen = now;
      if (message.type === "leave") { detach(s); ws.close(1000); return; }
      if (message.type === "input") s.room?.setInput(s.id, message.heading, message.boost, message.seq);
      if (message.type === "respawn" && now - s.lastRespawn >= 1000) {
        const snake = s.room?.snakes.get(s.id);
        if (snake && !snake.alive) { s.lastRespawn = now; s.result = undefined; s.room?.spawn(snake); }
      }
    });
    ws.on("error", () => {});
    ws.on("close", () => {
      clearTimeout(joinTimer); ipCounts.set(ip, Math.max(0, (ipCounts.get(ip) ?? 1) - 1));
      if (s?.ws === ws) {
        s.ws = undefined; s.disconnectedAt = Date.now();
        const snake = s.room?.snakes.get(s.id); if (snake) { snake.connected = false; snake.boosting = false; }
      }
    });
  });
});
let previous = performance.now(), accumulator = 0, broadcasts = 0, lastHeartbeat = Date.now();
const loop = setInterval(() => {
  const measured = performance.now(); accumulator += Math.min(100, measured - previous); previous = measured;
  const now = Date.now();
  matchmake(now);
  for (const s of sessions.values()) {
    if (s.disconnectedAt && now - s.disconnectedAt > LIVE_RULES.reconnectMs) { detach(s); continue; }
    if (s.ws && now - s.lastSeen > 10000) s.ws.close(1001, "Heartbeat timeout");
  }
  while (accumulator >= LIVE_RULES.tickMs) {
    for (const { world } of rooms.values()) world.step();
    accumulator -= LIVE_RULES.tickMs; broadcasts += LIVE_RULES.tickMs;
  }
  for (const room of rooms.values()) {
    const occupants = [...sessions.values()].filter(s => s.room === room.world);
    if (!occupants.length) { room.vacantSince ??= now; if (now - room.vacantSince > LIVE_RULES.idleRoomMs) rooms.delete(room.world.roomId); }
    else room.vacantSince = undefined;
    for (const death of room.world.deaths.splice(0)) {
      const s = occupants.find(s => s.id === death.id); if (!s) continue;
      s.result = resultFor(s, death); send(s.ws, { type: "result", result: s.result });
    }
    if (broadcasts < LIVE_RULES.snapshotMs) continue;
    if (room.world.keyframe || room.world.tick % 100 === 0) {
      const state = room.world.snapshot(now); for (const s of occupants) send(s.ws, { type: "snapshot", state });
    } else {
      const snakes = [...room.world.snakes.values()].map(({ segments, ...pose }) => ({ ...pose, trail: room.world.trails.get(pose.id) ?? [] }));
      for (const s of occupants) send(s.ws, { type: "delta", roomId: room.world.roomId, tick: room.world.tick, serverTime: now,
        snakes, removed: [], food: [...room.world.added.values()], eaten: [...room.world.eaten], powers: room.world.powers });
    }
    room.world.clearNetworkChanges();
  }
  if (broadcasts >= LIVE_RULES.snapshotMs) broadcasts = 0;
  if (now - lastHeartbeat > 3000) { lastHeartbeat = now; for (const s of sessions.values()) send(s.ws, { type: "ping" }); }
}, LIVE_RULES.tickMs);
http.listen(port, "0.0.0.0", () => console.log(`SnakeArena live server listening on ${port}`));
function shutdown() {
  if (draining) return; draining = true; clearInterval(loop);
  for (const s of sessions.values()) s.ws?.close(1012, "Server restarting");
  http.close(() => { db.close(); process.exit(0); });
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on("SIGTERM", shutdown); process.on("SIGINT", shutdown);