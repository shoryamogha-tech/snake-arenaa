import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Settings } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import {
  createCustomRoom,
  joinCustomRoom,
  startCustomMatch,
  rematchCustomRoom,
  leaveCustomRoom,
  getCustomRoomState,
  updateCustomRoomPlayerStats,
  postCustomRoomEvent,
} from "@/lib/customRoom.functions";
import { playSfx, duckFor } from "@/lib/sfx";
import { showRewardedAd, isTestAdMode, canShowRewardedAd, preloadRewardedAd } from "@/lib/adBridge";
import { adjustCoins, COINS_PER_KILL, remainingScorePayout } from "@/lib/economy";
import { Button } from "@/components/ui/button";
import { drawSnakeModel, snakeRadius } from "@/lib/game/renderSnake";
import { createArenaFx } from "@/lib/game/arenaFx";
import { foodAhead } from "@/lib/game/eating";
import { addLocalXp, matchXp } from "@/lib/levels";
import { BoostButton, HudStats } from "@/components/ArenaHud";
import { easeBody } from "@/lib/game/bodyShape";
import { drawParticles, emitEffect, type Particle } from "@/lib/game/effects";
import { createSharedFood, type FoodClaim } from "@/lib/game/sharedFood";
import { drawArenaFood, pickupRadius, MAGNET_DURATION_MS, MAGNET_RADIUS, type ArenaFood } from "@/lib/game/food";
import { advanceFixedSteps, SIMULATION_STEP_MS } from "@/lib/game/fixedStep";
import { botTraits, largerArenaSize, type BotTraits } from "@/lib/game/arenaRules";
import { scoreFromLength } from "@/lib/game/matchScore";
import { createTouchStick } from "@/lib/game/touchStick";
import { createRenderQuality } from "@/lib/game/renderQuality";

// particle palettes mirroring the main game's EFFECTS list


type Room = {
  id: string;
  code: string;
  host_id: string;
  host_name: string;
  duration_seconds: number;
  status: string;
  countdown_at: string | null;
  started_at: string | null;
  ends_at: string | null;
};

type RoomPlayer = {
  id: string;
  room_id: string;
  player_id: string;
  name: string;
  color: string;
  is_host: boolean;
  score: number;
  kills: number;
  alive: boolean;
};

type RoomEvent = { id: number; kind: string; message: string; created_at: string };

type Vec = { x: number; y: number };
type Seg = Vec;
type Remote = { level?: number; glow?: string; flag?: string; avatar?: string; effect?: string;
  id: string;
  name: string;
  color: string;
  segs: Seg[];
  score: number;
  alive: boolean;
  t: number;
};
type Snake = {
  x: number;
  y: number;
  angle: number;
  segments: Seg[];
  length: number;
  color: string;
  glow: string;
  alive: boolean;
  isBot: boolean;
  name: string;
  botIndex: number;
  traits: BotTraits;
  thinkIn: number;
  targetAngle: number;
  magnetMs: number;
};
type Food = ArenaFood;

const MAP_SIZE = largerArenaSize(5000);
const ARENA_R = MAP_SIZE / 2 - 40;
const CX = MAP_SIZE / 2;
const CY = MAP_SIZE / 2;
const BASE_SPEED = 3;
const BOOST_SPEED = 5.4;
const TURN_RATE = 0.12;
const SEG_SPACING = 6;
const START_LEN = 30;
const GAME_VIEW_SCALE = 1.3;

function rand(a: number, b: number) {
  return a + Math.random() * (b - a);
}
function inArena(x: number, y: number, pad = 0) {
  const dx = x - CX;
  const dy = y - CY;
  const rr = ARENA_R - pad;
  return dx * dx + dy * dy < rr * rr;
}
function randInArena(pad = 60): Vec {
  for (let i = 0; i < 50; i++) {
    const x = rand(pad, MAP_SIZE - pad);
    const y = rand(pad, MAP_SIZE - pad);
    if (inArena(x, y, pad)) return { x, y };
  }
  return { x: CX, y: CY };
}
function makeSnake(color: string, glow: string, name: string, isBot: boolean, botIndex = -1): Snake {
  const traits = botTraits(botIndex);
  const startLength = isBot ? traits.startLength : START_LEN;
  const p = randInArena(Math.max(300, startLength * SEG_SPACING));
  const angle = Math.random() * Math.PI * 2;
  const segments: Seg[] = [];
  for (let i = 0; i < startLength; i++) {
    segments.push({ x: p.x - Math.cos(angle) * i * SEG_SPACING, y: p.y - Math.sin(angle) * i * SEG_SPACING });
  }
  return { x: p.x, y: p.y, angle, segments, length: startLength, color, glow, alive: true, isBot, name, botIndex, traits, thinkIn: 0, targetAngle: angle, magnetMs: 0 };
}

function getPlayerId() {
  if (typeof window === "undefined") return "server";
  let id = localStorage.getItem("slitherPlayerId");
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem("slitherPlayerId", id);
  }
  return id;
}

function fmtClock(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

const LAST_ROOM_KEY = "snakearena-last-room";

export default function CustomRoom({
  nickname,
  color,
  glow,
  avatar = "",
  effectId = "none",
  flag = "",
  level = 0,
  soundVol = 0.7,
  musicVol = 0.4,
  inviteCode = "",
  onExit,
}: {
  nickname: string;
  color: string;
  glow: string;
  avatar?: string;
  effectId?: string;
  flag?: string;
  level?: number;
  soundVol?: number;
  musicVol?: number;
  inviteCode?: string;
  onExit: () => void;
}) {

  const playerId = useMemo(getPlayerId, []);
  const [accessToken, setAccessToken] = useState("");
  const fetchRoomState = useServerFn(getCustomRoomState);
  const updatePlayerStats = useServerFn(updateCustomRoomPlayerStats);
  const postRoomEvent = useServerFn(postCustomRoomEvent);
  useEffect(() => {
    const stored = localStorage.getItem(`snakearena-room-access-${playerId}`);
    if (stored) setAccessToken(stored);
  }, [playerId]);
  const name = (nickname || "Player").slice(0, 16);

  const [view, setView] = useState<"menu" | "create" | "join" | "lobby" | "playing" | "results">(inviteCode ? "join" : "menu");
  const [room, setRoom] = useState<Room | null>(null);
  const [players, setPlayers] = useState<RoomPlayer[]>([]);
  const [events, setEvents] = useState<RoomEvent[]>([]);
  const [duration, setDuration] = useState<180 | 300 | 600>(300);
  const [codeInput, setCodeInput] = useState(inviteCode);
  const [reconnecting, setReconnecting] = useState(false);
  const [lastRoom, setLastRoom] = useState(() =>
    typeof window === "undefined" ? "" : localStorage.getItem(LAST_ROOM_KEY) ?? "",
  );
  const rememberRoom = useCallback((code: string) => {
    if (code) localStorage.setItem(LAST_ROOM_KEY, code);
    else localStorage.removeItem(LAST_ROOM_KEY);
    setLastRoom(code);
  }, []);
  // Difference between the server clock and this device's clock.
  const clockOffsetRef = useRef(0);
  const serverTime = () => Date.now() + clockOffsetRef.current;
  const pollingRef = useRef(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [connected, setConnected] = useState(false);

  // in-match UI state
  const [score, setScore] = useState(0);
  const [kills, setKills] = useState(0);
  const [death, setDeath] = useState<{ killer: string; score: number; kills: number; at: number } | null>(null);
  const [respawning, setRespawning] = useState(0);
  // rewarded-respawn state (one per match)
  const [respawnUsed, setRespawnUsed] = useState(false);
  const [spectating, setSpectating] = useState(false);
  const [adRunning, setAdRunning] = useState(false);
  const [adSeconds, setAdSeconds] = useState(0);
  const adRequestRef = useRef<AbortController | null>(null);
  useEffect(() => {
    preloadRewardedAd();
    return () => adRequestRef.current?.abort();
  }, []);
  const [adNote, setAdNote] = useState("");
  const invulnUntilRef = useRef(0);
  const [invulnLeft, setInvulnLeft] = useState(0);

  const scoreRef = useRef(0);
  const paidScoreCoinsRef = useRef(0);
  const [earnedScoreCoins, setEarnedScoreCoins] = useState(0);
  const settleScoreCoins = useCallback(() => {
    const delta = remainingScorePayout(scoreRef.current, paidScoreCoinsRef.current);
    if (delta > 0) {
      adjustCoins(delta);
      paidScoreCoinsRef.current += delta;
      setEarnedScoreCoins(paidScoreCoinsRef.current);
    }
  }, []);
  const killsRef = useRef(0);
  const roomRef = useRef<Room | null>(null);
  roomRef.current = room;
  const channelRef = useRef<RealtimeChannel | null>(null);
  const remotesRef = useRef<Map<string, Remote>>(new Map());
  const stateRef = useRef<{
    player: Snake;
    food: Food[];
    magnets: Vec[];
    cam: Vec;
    mouse: Vec | null;
    steer: Vec | null;
    boost: boolean;
  } | null>(null);
  const deadRef = useRef(false);
  const [magnetSeconds, setMagnetSeconds] = useState(0);
  const killerRef = useRef("the arena wall");

  // in-match settings overlay
  const [showSettings, setShowSettings] = useState(false);
  const [sound, setSound] = useState(soundVol);
  const [music, setMusic] = useState(musicVol);
  const soundRef = useRef(sound);
  soundRef.current = sound;
  // Post-death duck: gameplay audio quiets down, then swells back on respawn.
  const duckRef = useRef(1);
  const sfx = useCallback(
    (kind: "eat" | "bigEat" | "kill" | "death" | "respawn") =>
      playSfx(
        kind,
        soundRef.current * (kind === "death" || kind === "respawn" ? 1 : duckRef.current),
      ),
    [],
  );

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);


  // ---------- shared food ----------
  const foodRef = useRef<ReturnType<typeof createSharedFood> | null>(null);
  const presentRef = useRef(new Map<string, number>());
  /** The host decides who ate what; if the host is away, the lowest present id does. */
  const arbiter = useCallback(() => {
    const here = [playerId, ...[...presentRef.current].filter(([, at]) => Date.now() - at < 3500).map(([id]) => id)];
    const host = roomRef.current?.host_id;
    return host && here.includes(host) ? host : here.sort()[0];
  }, [playerId]);
  const award = useCallback((by: string, items: FoodClaim[]) => {
    const food = foodRef.current;
    if (!food) return;
    for (const [index, generation] of items) {
      const eaten = food.itemAt(index, generation - 1);
      food.advance(index, generation);
      const st = stateRef.current;
      if (by !== playerId || !st) continue;
      st.player.length += eaten.value;
      scoreRef.current = scoreFromLength(st.player.length, START_LEN);
      setScore(scoreRef.current);
      sfx(eaten.value >= 5 ? "bigEat" : "eat");
    }
  }, [playerId, sfx]);
  const grant = useCallback((by: string, items: FoodClaim[]) => {
    const food = foodRef.current;
    const taken: FoodClaim[] = [];
    for (const [index, generation] of items) {
      if (food?.claim(index, generation)) taken.push([index, generation + 1]);
    }
    if (!taken.length) return;
    void channelRef.current?.send({ type: "broadcast", event: "taken", payload: { by, items: taken } });
    award(by, taken);
  }, [award]);
  const claimFood = useCallback((items: FoodClaim[]) => {
    if (arbiter() === playerId) grant(playerId, items);
    else void channelRef.current?.send({ type: "broadcast", event: "claim", payload: { by: playerId, items } });
  }, [arbiter, grant, playerId]);

  // ---------- room realtime ----------
  const refreshRoom = useCallback(async (roomId: string) => {
    if (!accessToken || pollingRef.current) return; // one at a time, so replies stay in order
    pollingRef.current = true;
    const sentAt = Date.now();
    // A request that never answers must not stop all later polls.
    const state = await Promise.race([
      fetchRoomState({ data: { roomId, playerId, accessToken } }).catch(() => null),
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 8000)),
    ]);
    pollingRef.current = false;
    if (roomRef.current?.id !== roomId) return; // left while waiting
    if (!state) {
      setReconnecting(true); // keep the seat and try again on the next poll
      return;
    }
    setReconnecting(false);
    if (!state.ok) {
      settleScoreCoins();
      setRoom(null);
      setPlayers([]);
      setAccessToken("");
      if (state.error.startsWith("The host closed")) rememberRoom("");
      setError(state.error);
      setView("menu");
      return;
    }
    clockOffsetRef.current = state.serverNow - (sentAt + Date.now()) / 2;
    setRoom(state.room as Room);
    setPlayers(state.players as RoomPlayer[]);
    setEvents(state.events as RoomEvent[]);
  }, [accessToken, fetchRoomState, playerId, settleScoreCoins, rememberRoom]);

  useEffect(() => {
    if (!room?.id) return;
    const roomId = room.id;
    const ch = supabase
      .channel(`custom-room-${roomId}`)
      .on("broadcast", { event: "snake" }, ({ payload }) => {
        const p = payload as Remote & { id: string };
        if (p.id === playerId) return;
        remotesRef.current.set(p.id, { ...p, t: Date.now() });
      })
      .on("broadcast", { event: "here" }, ({ payload }) => {
        presentRef.current.set((payload as { id: string }).id, Date.now());
      })
      .on("broadcast", { event: "claim" }, ({ payload }) => {
        const { by, items } = payload as { by: string; items: FoodClaim[] };
        if (arbiter() !== playerId) return;
        grant(by, items);
      })
      .on("broadcast", { event: "taken" }, ({ payload }) => {
        const { by, items } = payload as { by: string; items: FoodClaim[] };
        award(by, items);
      })
      .on("broadcast", { event: "food" }, ({ payload }) => {
        for (const [i, g] of (payload as { items: FoodClaim[] }).items) foodRef.current?.advance(i, g);
      })
      .on("broadcast", { event: "kill" }, ({ payload }) => {
        const p = payload as { killerId: string; killerName: string; victimName: string };
        if (p.killerId === playerId) {
          killsRef.current += 1;
          setKills(killsRef.current);
          adjustCoins(COINS_PER_KILL);
          playSfx("kill", soundRef.current);
        }
      })
      .subscribe((status) => setConnected(status === "SUBSCRIBED"));
    channelRef.current = ch;
    // Presence continues while dead, so the arbiter stays known to everyone.
    const presence = window.setInterval(() => {
      void ch.send({ type: "broadcast", event: "here", payload: { id: playerId } });
      const changed = foodRef.current?.changed();
      if (changed?.length && arbiter() === playerId) void ch.send({ type: "broadcast", event: "food", payload: { items: changed } });
    }, 1000);
    refreshRoom(roomId);
    const poll = window.setInterval(() => refreshRoom(roomId), 1500);
    return () => {
      window.clearInterval(poll);
      window.clearInterval(presence);
      supabase.removeChannel(ch);
      channelRef.current = null;
    };
  }, [room?.id, refreshRoom, playerId, arbiter, grant, award]);

  // heartbeat + drive view from authoritative room status
  useEffect(() => {
    if (!room) return;
    if (room.status === "lobby" && view !== "lobby") setView("lobby");
    if ((room.status === "countdown" || room.status === "active") && view !== "playing") {
      if (view === "lobby" || view === "results") {
        scoreRef.current = 0;
        paidScoreCoinsRef.current = 0;
        setEarnedScoreCoins(0);
        killsRef.current = 0;
        setScore(0);
        setKills(0);
        setDeath(null);
        setRespawnUsed(false);
        setSpectating(false);
        setAdNote("");
        setView("playing");
      }
    }
    if (room.status === "ended" && view !== "results") {
      settleScoreCoins();
      addLocalXp(matchXp(scoreRef.current, killsRef.current), `${room.id}:${room.started_at}`);
      // Send the final score; the last timed update may be two seconds old.
      void updatePlayerStats({ data: {
        roomId: room.id, playerId, accessToken, score: scoreRef.current,
        kills: killsRef.current, alive: !deadRef.current,
      } }).catch(() => undefined);
      setView("results");
    }
  }, [room, view, settleScoreCoins, updatePlayerStats, playerId, accessToken]);

  // push live score/kills to the shared scoreboard
  // Depend on the id only: the room object is replaced on every poll, which kept
  // restarting this timer before it could ever fire.
  const liveRoomId = room?.id;
  useEffect(() => {
    if (view !== "playing" || !liveRoomId) return;
    const t = setInterval(() => {
      void updatePlayerStats({ data: {
        roomId: liveRoomId, playerId, accessToken, score: scoreRef.current,
        kills: killsRef.current, alive: !deadRef.current,
      } });
    }, 2000);
    return () => clearInterval(t);
  }, [view, liveRoomId, playerId, accessToken, updatePlayerStats]);

  const logEvent = useCallback(
    (kind: string, message: string) => {
      const r = roomRef.current;
      if (!r) return;
      if (kind === "kill" || kind === "respawn") {
        void postRoomEvent({ data: { roomId: r.id, playerId, accessToken, kind, message } });
      }
    },
    [playerId, accessToken, postRoomEvent],
  );

  // ---------- actions ----------
  const doCreate = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await createCustomRoom({ data: { playerId, name, durationSeconds: duration, color } });
      if (!res.ok) setError(res.error);
      else {
        setAccessToken(res.accessToken);
        localStorage.setItem(`snakearena-room-access-${playerId}`, res.accessToken);
        localStorage.setItem(`snakearena-room-access-${res.room.code}`, res.accessToken);
        rememberRoom(res.room.code);
        setRoom(res.room as Room);
        setView("lobby");
      }
    } catch {
      setError("Network error. Check your connection and try again.");
    }
    setBusy(false);
  };

  const doJoin = async () => {
    const code = codeInput.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(code)) {
      setError("Enter a valid 6-character room code.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const savedToken = localStorage.getItem(`snakearena-room-access-${code}`)
        || localStorage.getItem(`snakearena-room-access-${playerId}`) || "";
      const res = await joinCustomRoom({ data: {
        playerId, name, code, color,
        ...(savedToken ? { accessToken: savedToken } : {}),
      } });
      if (!res.ok) setError(res.error);
      else {
        setAccessToken(res.accessToken);
        localStorage.setItem(`snakearena-room-access-${playerId}`, res.accessToken);
        localStorage.setItem(`snakearena-room-access-${res.room.code}`, res.accessToken);
        rememberRoom(res.room.code);
        setRoom(res.room as Room);
        setView("lobby");
      }
    } catch {
      setError("Network error. Check your connection and try again.");
    }
    setBusy(false);
  };

  const doStart = async () => {
    if (!room || !accessToken) return;
    setBusy(true);
    const res = await startCustomMatch({ data: { playerId, roomId: room.id, accessToken } }).catch(() => null);
    if (!res) setError("Network error. Try starting again.");
    else if (!res.ok) setError(res.error);
    else setError("");
    setBusy(false);
  };

  const doRematch = async () => {
    if (!room || !accessToken) return;
    setBusy(true);
    const res = await rematchCustomRoom({ data: { playerId, roomId: room.id, accessToken } }).catch(() => null);
    if (res && !res.ok) setError(res.error);
    setBusy(false);
  };

  const doLeave = async () => {
    settleScoreCoins();
    adRequestRef.current?.abort();
    const r = roomRef.current;
    if (r && accessToken) await leaveCustomRoom({ data: { playerId, roomId: r.id, accessToken } }).catch(() => undefined);
    if (r) {
      localStorage.removeItem(`snakearena-room-access-${playerId}`);
      localStorage.removeItem(`snakearena-room-access-${r.code}`);
      rememberRoom("");
    }
    setAccessToken("");
    setRoom(null);
    setPlayers([]);
    setEvents([]);
    onExit();
  };

  // closing the tab frees the seat (and ends the room if this is the host)
  useEffect(() => {
    const onUnload = () => {
      const r = roomRef.current;
      if (r && accessToken) {
        navigator.sendBeacon?.("/api/public/close-room", JSON.stringify({ roomId: r.id, playerId, accessToken }));
      }
    };
    window.addEventListener("pagehide", onUnload);
    return () => window.removeEventListener("pagehide", onUnload);
  }, [playerId, accessToken]);

  const isHost = room?.host_id === playerId;
  const countdownLeft = room?.started_at ? Date.parse(room.started_at) - (now + clockOffsetRef.current) : 0;
  const inCountdown = view === "playing" && countdownLeft > 0;
  const timeLeft = room?.ends_at ? Math.max(0, Date.parse(room.ends_at) - (now + clockOffsetRef.current)) : 0;

  // ---------- game loop ----------
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (view !== "playing") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    let viewWidth = 0;
    const quality = createRenderQuality();
    let viewHeight = 0;
    const resize = () => {
      viewWidth = window.innerWidth * GAME_VIEW_SCALE;
      viewHeight = window.innerHeight * GAME_VIEW_SCALE;
      const renderScale = Math.min(window.devicePixelRatio || 1, quality.scale);
      canvas.width = Math.round(window.innerWidth * renderScale);
      canvas.height = Math.round(window.innerHeight * renderScale);
      ctx.setTransform(renderScale / GAME_VIEW_SCALE, 0, 0, renderScale / GAME_VIEW_SCALE, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const player = makeSnake(color, glow, name, false);
    const match = roomRef.current;
    const shared = createSharedFood(`${match?.id}:${match?.started_at}`, 900, CX, ARENA_R - 110);
    foodRef.current = shared;
    const food: Food[] = shared.items;
    const particles: Particle[] = [];
    const fx = createArenaFx(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    const shownBodies = new Map<string, Seg[]>();
    const pending = new Map<number, number>(); // slot -> time the claim was sent
    const magnets = Array.from({ length: 8 }, () => randInArena(110));
    setMagnetSeconds(0);
    stateRef.current = { player, food, magnets, cam: { x: player.x, y: player.y }, mouse: null, steer: null, boost: false };
    deadRef.current = false;
    const releaseControls = () => {
      stickRef.current?.reset();
    };
    const resetTiming = () => {
      releaseControls();
      last = performance.now();
      accumulator = 0;
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const st = stateRef.current;
      if (st) st.mouse = { x: e.clientX * GAME_VIEW_SCALE, y: e.clientY * GAME_VIEW_SCALE };
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      if (e.target instanceof Element && e.target.closest("button,input,select,textarea,[role='button']")) return;
      const st = stateRef.current;
      if (st) st.boost = true;
    };
    const onUp = (e: PointerEvent) => {
      const st = stateRef.current;
      if (e.pointerType === "mouse" && st) st.boost = false;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || (e.target instanceof Element && e.target.closest("button,input,select,textarea"))) return;
      e.preventDefault();
      const st = stateRef.current;
      if (st) st.boost = e.type === "keydown";
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("blur", releaseControls);
    document.addEventListener("visibilitychange", resetTiming);

    let lastBroadcast = 0;
    let last = performance.now();
    let accumulator = 0;

    const stepSnake = (s: Snake, target: number, boost: boolean) => {
      s.magnetMs = Math.max(0, s.magnetMs - SIMULATION_STEP_MS);
      let diff = target - s.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const turn = TURN_RATE * (s.isBot && s.traits.veryEasy ? 0.45 : 1);
      s.angle += Math.max(-turn, Math.min(turn, diff));
      const speed = boost && s.length > START_LEN + 6 ? BOOST_SPEED : BASE_SPEED;
      s.x += Math.cos(s.angle) * speed;
      s.y += Math.sin(s.angle) * speed;
      if (boost && s.length > START_LEN + 6) s.length -= 0.06;
      s.segments.unshift({ x: s.x, y: s.y });
      while (s.segments.length > Math.floor(s.length)) s.segments.pop();
      if (!inArena(s.x, s.y, 6)) s.alive = false;
    };

    const loop = (ts: number) => {
      const elapsed = Math.max(0, ts - last);
      last = ts;
      const timing = advanceFixedSteps(accumulator, elapsed);
      accumulator = timing.remainderMs;
      const st = stateRef.current;
      if (!st) return;
      const r = roomRef.current;
      const waiting = r?.started_at ? Date.parse(r.started_at) - serverTime() > 0 : false;

      for (let simulationStep = 0; simulationStep < timing.steps && !waiting && !deadRef.current; simulationStep++) {
        killerRef.current = "the arena wall";
        // ---- player ----
        const p = st.player;
        let target = p.angle;
        if (st.steer) target = Math.atan2(st.steer.y, st.steer.x);
        else if (st.mouse) target = Math.atan2(st.mouse.y - viewHeight / 2, st.mouse.x - viewWidth / 2);
        stepSnake(p, target, st.boost);

        for (const s of [p]) {
          if (!s.alive) continue;
          for (let i = 0; i < magnets.length; i++) {
            const pickup = magnets[i];
            if (!pickup || (pickup.x - s.x) ** 2 + (pickup.y - s.y) ** 2 > 30 ** 2) continue;
            s.magnetMs = MAGNET_DURATION_MS;
            magnets[i] = randInArena(110);
            if (s === p) sfx("bigEat");
          }
        }
        setMagnetSeconds(Math.ceil(p.magnetMs / 1000));
        // ---- shared food ----
        const reach = p.magnetMs > 0 ? MAGNET_RADIUS : 0;
        const claims: FoodClaim[] = [];
        for (let i = 0; p.alive && i < food.length; i++) {
          const f = food[i]!;
          if (pending.has(i)) continue;
          if ((f.x - p.x) ** 2 + (f.y - p.y) ** 2 < Math.max(reach, pickupRadius(snakeRadius(scoreRef.current), f.r)) ** 2) {
            claims.push([i, shared.generations[i]!]);
            pending.set(i, Date.now());
          }
        }
        if (claims.length) claimFood(claims);
        for (const [i, at] of pending) if (Date.now() - at > 1500) pending.delete(i);

        // ---- collisions vs remote players ----
        const nowMs = Date.now();
        for (const [, rp] of remotesRef.current) {
          if (nowMs - rp.t > 3000 || !rp.alive) continue;
          for (let i = 6; i < rp.segs.length; i += 2) {
            const sg = rp.segs[i];
            if ((sg.x - p.x) ** 2 + (sg.y - p.y) ** 2 < 110) {
              p.alive = false;
              killerRef.current = rp.name;
              channelRef.current?.send({
                type: "broadcast",
                event: "kill",
                payload: { killerId: rp.id, killerName: rp.name, victimName: name },
              });
              logEvent("kill", `${rp.name} eliminated ${name}`);
              break;
            }
          }
          if (!p.alive) break;
        }

        if (!p.alive && Date.now() < invulnUntilRef.current) {
          // post-respawn shield: shrug off the hit instead of dying
          p.alive = true;
          killerRef.current = "the arena wall";
        }

        if (!p.alive) {
          deadRef.current = true;
          settleScoreCoins();
          sfx("death");
          setDeath({ killer: killerRef.current, score: scoreRef.current, kills: killsRef.current, at: Date.now() });
        }


        // ---- broadcast own snake ----
        if (ts - lastBroadcast > 80) {
          lastBroadcast = ts;
          const segs: Seg[] = [];
          for (let i = 0; i < p.segments.length; i += 3) segs.push({ x: Math.round(p.segments[i].x), y: Math.round(p.segments[i].y) });
          channelRef.current?.send({
            type: "broadcast",
            event: "snake",
            payload: { id: playerId, name, color, glow, flag, level, avatar, effect: effectId, segs, score: scoreRef.current, alive: p.alive },
          });
        }
      }

      if (quality.sample(elapsed)) resize();
      // Draw between the last two physics steps so motion stays even on any screen.
      const alpha = waiting || deadRef.current ? 1 : accumulator / SIMULATION_STEP_MS;
      // ---- camera ----
      const own = st.player.segments;
      const p = {
        x: own[0]!.x * alpha + (own[1] ?? own[0])!.x * (1 - alpha),
        y: own[0]!.y * alpha + (own[1] ?? own[0])!.y * (1 - alpha),
        angle: st.player.angle,
        alive: st.player.alive,
      };
      const cameraBlend = 1 - Math.exp(-(elapsed / 1000) * 7.68);
      st.cam.x += (p.x - st.cam.x) * cameraBlend;
      st.cam.y += (p.y - st.cam.y) * cameraBlend;

      // ---- render ----
      const w = viewWidth;
      const h = viewHeight;
      ctx.fillStyle = "#5b1717";
      ctx.fillRect(0, 0, w, h);
      const ox = w / 2 - st.cam.x;
      const oy = h / 2 - st.cam.y;

      ctx.save();
      ctx.beginPath();
      ctx.arc(CX + ox, CY + oy, ARENA_R, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "#3f8f38";
      ctx.fillRect(0, 0, w, h);
      const grid = 80;
      ctx.fillStyle = "rgba(255,255,255,0.05)";
      const startX = Math.floor((st.cam.x - w / 2) / grid) * grid;
      const startY = Math.floor((st.cam.y - h / 2) / grid) * grid;
      for (let gx = startX; gx < st.cam.x + w / 2 + grid; gx += grid) {
        for (let gy = startY; gy < st.cam.y + h / 2 + grid; gy += grid) {
          if (((gx / grid) | 0) % 2 === ((gy / grid) | 0) % 2) ctx.fillRect(gx + ox, gy + oy, grid, grid);
        }
      }
      for (const [index, f] of food.entries()) {
        if (pending.has(index)) continue;
        if (f.x + ox < -120 || f.y + oy < -120 || f.x + ox > w + 120 || f.y + oy > h + 120) continue;
        const at = f;
        const sx = at.x + ox;
        const sy = at.y + oy;
        if (sx < -20 || sy < -20 || sx > w + 20 || sy > h + 20) continue;
        drawArenaFood(ctx, f, sx, sy);
      }

      ctx.font = "28px sans-serif";
      ctx.textAlign = "center";
      for (const magnet of st.magnets) {
        const x = magnet.x + ox, y = magnet.y + oy;
        if (x >= -30 && y >= -30 && x <= w + 30 && y <= h + 30) ctx.fillText("🧲", x, y);
      }

      ctx.globalAlpha = 1;

      const toView = (segs: Seg[], blend: number) => segs.map((to, i) => {
        const from = segs[i + 1] ?? to;
        return { x: from.x + (to.x - from.x) * blend + ox, y: from.y + (to.y - from.y) * blend + oy };
      });
      const show = (id: string, points: Seg[], who: { color: string; glow?: string; name: string; flag?: string; level?: number; avatar?: string; effect?: string; score: number }, self: boolean) => {
        const next = points[1] ?? points[0]!;
        const angle = Math.atan2(points[0]!.y - next.y, points[0]!.x - next.x);
        const radius = snakeRadius(who.score);
        const glowColor = who.glow ?? who.color;
        drawSnakeModel(ctx, {
          id, points, radius, angle, color: who.color, glow: glowColor, name: who.name,
          flag: who.flag, level: who.level, avatar: who.avatar, isSelf: self, score: who.score,
          hungry: foodAhead(food, { x: points[0]!.x - ox, y: points[0]!.y - oy }, angle, radius + 60), boosting: self && stateRef.current?.boost,
        }, w, h, ts);
        emitEffect(particles, who.effect ?? "none", { segments: points.map((pt) => ({ x: pt.x - ox, y: pt.y - oy })), angle, size: radius, glow: glowColor }, elapsed);
      };
      drawParticles(ctx, particles, elapsed, ox, oy, w, h);
      for (const [id, rp] of remotesRef.current) {
        if (Date.now() - rp.t > 4000 || !rp.segs.length) continue;
        const body = easeBody(shownBodies.get(id), rp.segs, elapsed);
        shownBodies.set(id, body);
        fx.track(id, body[0]!, rp.score, rp.alive, rp.color, false, ts);
        if (rp.alive) show(id, toView(body, 1), rp, false);
      }
      fx.track("private-player", st.player.segments[0]!, scoreRef.current, !deadRef.current, color, true, ts);
      if (!deadRef.current)
        show("private-player", toView(st.player.segments, alpha), { color, glow, name, flag, level, avatar, effect: effectId, score: scoreRef.current }, true);
      // Same minimap position as Offline: bottom left.
      const mapR = 44, mapX = mapR + 10, mapY = h - mapR - 10;
      ctx.fillStyle = "rgba(10,35,20,0.8)";
      ctx.beginPath();
      ctx.arc(mapX, mapY, mapR, 0, Math.PI * 2);
      ctx.fill();
      const dot = (x: number, y: number, fill: string, size: number) => {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(mapX + ((x - CX) / ARENA_R) * mapR, mapY + ((y - CX) / ARENA_R) * mapR, size, 0, Math.PI * 2);
        ctx.fill();
      };
      for (const rp of remotesRef.current.values()) if (rp.alive && rp.segs[0] && Date.now() - rp.t < 4000) dot(rp.segs[0].x, rp.segs[0].y, rp.color, 2.5);
      if (!deadRef.current) dot(p.x, p.y, "#ffffff", 3.5);
      fx.draw(ctx, (x, y) => ({ x: x + ox, y: y + oy }), ts);
      ctx.restore();


      ctx.beginPath();
      ctx.arc(CX + ox, CY + oy, ARENA_R, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(239,68,68,${0.6 + 0.3 * Math.sin(ts / 300)})`;
      ctx.lineWidth = 10;
      ctx.stroke();

      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("blur", releaseControls);
      document.removeEventListener("visibilitychange", resetTiming);
    };
  }, [view, color, glow, name, playerId, logEvent, sfx, avatar, effectId, settleScoreCoins]);

  // shared revive helper: puts the player back in the same room/match
  const revive = useCallback(
    (keepProgress: boolean) => {
      const st = stateRef.current;
      if (st) {
        st.player = makeSnake(color, glow, name, false);
        if (keepProgress) st.player.length = START_LEN + scoreRef.current;
        st.cam = { x: st.player.x, y: st.player.y };
      }
      if (!keepProgress) {
        scoreRef.current = 0;
        paidScoreCoinsRef.current = 0;
        setScore(0);
      }
      invulnUntilRef.current = Date.now() + 3000;
      setInvulnLeft(3);
      deadRef.current = false;
      setSpectating(false);
      setDeath(null);
      sfx("respawn");
      duckFor(900, (m) => { duckRef.current = m; });
      logEvent("respawn", `${name} respawned`);
    },
    [color, glow, name, sfx, logEvent],
  );

  // shield countdown display
  useEffect(() => {
    if (invulnLeft <= 0) return;
    const t = setInterval(() => {
      const left = Math.ceil((invulnUntilRef.current - Date.now()) / 1000);
      setInvulnLeft(left > 0 ? left : 0);
      if (left <= 0) clearInterval(t);
    }, 250);
    return () => clearInterval(t);
  }, [invulnLeft]);

  // rewarded ad -> resume only after the reward is confirmed
  const watchAdToResume = async () => {
    const match = roomRef.current;
    if (respawnUsed || adRunning || adRequestRef.current || !match || match.status !== "active") return;
    const controller = new AbortController();
    adRequestRef.current = controller;
    setAdNote(isTestAdMode() ? "Development test ad…" : "Loading ad…");
    setAdRunning(true);
    setAdSeconds(0);
    const result = await showRewardedAd((s) => setAdSeconds(s), controller.signal);
    adRequestRef.current = null;
    if (controller.signal.aborted) return;
    setAdRunning(false);
    const current = roomRef.current;
    if (!current || current.id !== match.id || current.started_at !== match.started_at || current.status !== "active" || (current.ends_at && Date.parse(current.ends_at) <= serverTime()) || !deadRef.current) return;
    if (result.rewarded) {
      setRespawnUsed(true);
      setAdNote("");
      revive(true); // keep score, kills, room and connection intact
    } else {
      setAdNote(
        result.reason === "closed"
          ? "Ad closed early — no respawn earned."
          : "Ad unavailable right now. Try again or play again.",
      );
    }
  };

  // death screen -> respawn countdown (fresh start, score reset)
  const respawn = () => {
    setRespawning(3);
    const t = setInterval(() => {
      setRespawning((v) => {
        if (v <= 1) {
          clearInterval(t);
          revive(false);
          return 0;
        }
        return v - 1;
      });
    }, 1000);
  };

  // touch steering
  const stickBaseRef = useRef<HTMLDivElement>(null);
  const stickKnobRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef<ReturnType<typeof createTouchStick> | null>(null);
  stickRef.current ??= createTouchStick(
    () => stateRef.current,
    () => ({ base: stickBaseRef.current, knob: stickKnobRef.current }),
  );
  const onTouchStart = (e: React.TouchEvent) => stickRef.current?.start(Array.from(e.changedTouches));
  const onTouchMove = (e: React.TouchEvent) => stickRef.current?.move(Array.from(e.changedTouches));
  const onTouchEnd = (e: React.TouchEvent) => stickRef.current?.end(Array.from(e.changedTouches));

  const ranked = players
    // Your own row follows the live counters instead of the last server update.
    .map((p) => (view === "playing" && p.player_id === playerId ? { ...p, score, kills } : p)).sort((a, b) => b.score - a.score || b.kills - a.kills);
  const shell = "absolute inset-0 z-50 overflow-y-auto";

  // ---------------- gameplay view ----------------
  if (view === "playing") {
    return (
      <div className={`${shell} bg-[#5b1717]`} style={{ touchAction: "none" }}>
        <canvas ref={canvasRef} className="block h-full w-full cursor-crosshair" />
        <div
          className="absolute inset-0 z-10"
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
          onTouchCancel={onTouchEnd}
          style={{ touchAction: "none" }}
        />

        {/* live event feed — top-left, under the settings button */}
        <div className="pointer-events-none absolute left-2 top-12 z-20 w-40 space-y-1 sm:left-3 sm:top-14 sm:w-52">
          <div className="rounded-lg bg-black/40 px-2 py-1 text-[11px] font-black tracking-widest text-white/80 sm:text-[12px]">
            📡 LIVE FEED {connected ? "●" : "○"}
          </div>
          {events.slice(0, 5).map((ev) => (
            <div key={ev.id} className="truncate rounded-lg bg-black/30 px-2 py-1 text-[11px] text-white/90 sm:text-[12px]">
              {ev.kind === "kill" ? "💀" : ev.kind === "respawn" ? "✨" : "👋"} {ev.message}
            </div>
          ))}
        </div>

        {/* settings — top-left */}
        <button
          onClick={() => setShowSettings(true)}
          className="arena-settings-control absolute left-2 top-2 z-30 sm:left-3 sm:top-3"
          aria-label="Settings"
        >
          <Settings aria-hidden="true" />
        </button>


        {showSettings && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/70 p-6 backdrop-blur">
            <div className="w-full max-w-xs rounded-3xl bg-[#1f3b54] p-5 ring-4 ring-white/15">
              <h3 className="mb-4 text-center text-lg font-black text-white">⚙️ SETTINGS</h3>
              <label className="mb-3 block text-xs font-black text-white/80">
                <div className="mb-1 flex justify-between"><span>🔊 Sound</span><span>{sound}%</span></div>
                <input
                  type="range" min={0} max={100} value={sound}
                  onChange={(e) => setSound(Number(e.target.value))}
                  className="w-full accent-yellow-400"
                />
              </label>
              <label className="mb-4 block text-xs font-black text-white/80">
                <div className="mb-1 flex justify-between"><span>🎵 Music</span><span>{music}%</span></div>
                <input
                  type="range" min={0} max={100} value={music}
                  onChange={(e) => setMusic(Number(e.target.value))}
                  className="w-full accent-yellow-400"
                />
              </label>
              <button
                onClick={() => setShowSettings(false)}
                className="w-full rounded-full bg-yellow-400 py-3 font-black text-green-900 shadow-[0_4px_0_#a16207] active:translate-y-0.5"
              >
                ▶ RESUME
              </button>
              <button
                onClick={() => { setShowSettings(false); doLeave(); }}
                className="mt-2 w-full rounded-full bg-red-500 py-3 font-black text-white shadow-[0_4px_0_#7f1d1d] active:translate-y-0.5"
              >
                ✕ EXIT MATCH
              </button>
            </div>
          </div>
        )}


        {reconnecting && (
          <div className="pointer-events-none absolute left-1/2 top-14 -translate-x-1/2 rounded-full bg-red-600/90 px-3 py-1 text-[12px] font-black text-white">
            RECONNECTING…
          </div>
        )}
        {/* scoreboard — top-right */}
        <div className="pointer-events-none absolute right-2 top-2 z-20 max-w-[52vw] rounded-xl bg-black/35 px-2 py-1.5 text-[11px] ring-1 ring-white/10 sm:right-3 sm:top-3 sm:max-w-none sm:px-3 sm:py-2 sm:text-[11px]">
          <div className="mb-1 flex items-center justify-between gap-2 text-[11px] font-black tracking-widest text-white/90 sm:gap-4 sm:text-[11px]">
            <span>ROOM {room?.code}</span>
            <span className="text-yellow-300">{fmtClock(timeLeft)}</span>
          </div>
          <div className="space-y-0.5 font-mono">
            {ranked.map((p, i) => (
              <div key={p.id} className={`items-center gap-1.5 sm:gap-2 ${i >= 5 ? "hidden sm:flex" : "flex"} ${p.player_id === playerId ? "text-green-300" : "text-white/85"}`}>
                <span className="w-4 text-yellow-300/80">#{i + 1}</span>
                <span className="w-14 truncate font-bold sm:w-20">{p.name}</span>
                <span className="w-8 text-right tabular-nums sm:w-10">{p.score}</span>
                <span className="w-7 text-right tabular-nums text-red-300 sm:w-8">💀{p.kills}</span>
              </div>
            ))}
          </div>
        </div>

        <HudStats length={score} kills={kills} />
        <BoostButton onBoost={(on) => { if (stateRef.current) stateRef.current.boost = on; }} />


          <div ref={stickBaseRef} className="pointer-events-none absolute left-0 top-0 z-20 -ml-[60px] -mt-[60px] h-[120px] w-[120px] rounded-full border-2 border-white/40 bg-white/10" style={{ display: "none" }} />
          <div ref={stickKnobRef} className="pointer-events-none absolute left-0 top-0 z-20 -ml-[25px] -mt-[25px] h-[50px] w-[50px] rounded-full bg-yellow-300/80" style={{ display: "none" }} />

        {inCountdown && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/70 backdrop-blur">
            <div className="text-sm font-black tracking-[0.3em] text-white/90">MATCH STARTS IN</div>
            <div className="text-8xl font-black text-yellow-300 drop-shadow">{Math.ceil(countdownLeft / 1000)}</div>
            <div className="mt-2 text-xs text-white/90">{players.length} players • {room ? room.duration_seconds / 60 : 0} min</div>
          </div>
        )}

        {magnetSeconds > 0 && !death && <div role="status" className="pointer-events-none absolute left-1/2 top-24 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/60 px-3 py-1 text-sm font-bold text-white">🧲 MAGNET {magnetSeconds}s</div>}
        {invulnLeft > 0 && !death && (
          <div className="pointer-events-none absolute left-1/2 top-3 z-30 -translate-x-1/2 rounded-full bg-cyan-400/20 px-4 py-1 text-xs font-black text-cyan-100 ring-1 ring-cyan-300/50">
            SHIELDED {invulnLeft}s
          </div>
        )}

        {death && spectating && !inCountdown && (
          <div className="absolute inset-x-0 bottom-4 z-30 flex justify-center gap-2">
            <span className="rounded-full bg-black/60 px-4 py-2 text-xs font-black text-white/80 ring-1 ring-white/20">
              👁 SPECTATING
            </span>
            <button
              onClick={() => setSpectating(false)}
              className="rounded-full bg-white/15 px-4 py-2 text-xs font-black text-white ring-1 ring-white/25"
            >
              BACK TO OPTIONS
            </button>
          </div>
        )}

        {death && !spectating && !inCountdown && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-black/75 p-6 backdrop-blur">
            <h2 className="text-4xl font-black text-red-400">ELIMINATED</h2>
            <p className="text-white/80">Killed by <span className="font-black text-white">{death.killer}</span></p>
            <div className="flex gap-3">
              <div className="rounded-xl bg-white/10 px-5 py-2 text-center">
                <div className="text-[12px] uppercase text-white/90">Score</div>
                <div className="text-xl font-black text-yellow-300">{death.score}</div>
              </div>
              <div className="rounded-xl bg-white/10 px-5 py-2 text-center">
                <div className="text-[12px] uppercase text-white/90">Kills</div>
                <div className="text-xl font-black text-red-300">{death.kills}</div>
              </div>
            </div>
            {adRunning ? (
              <div className="mt-2 flex flex-col items-center gap-1">
                <div className="text-lg font-black text-white/85">
                  {adSeconds > 0 ? `Ad playing… ${adSeconds}s` : "Ad playing…"}
                </div>
                <div className="text-[11px] text-white/90">You resume only after the ad rewards you</div>
              </div>
            ) : respawning > 0 ? (
              <div className="mt-2 text-lg font-black text-white/80">Respawning in {respawning}…</div>
            ) : (
              <div className="mt-2 flex flex-col items-center gap-2">
                <Button
                  onClick={watchAdToResume}
                  disabled={respawnUsed || !canShowRewardedAd()}
                  className={`rounded-full px-10 py-3 font-black text-white shadow-[0_5px_0_#166534] active:translate-y-1 ${
                    respawnUsed ? "cursor-not-allowed bg-white/15 shadow-none" : "bg-green-500"
                  }`}
                >
                  {respawnUsed ? "RESPAWN USED" : !canShowRewardedAd() ? "ADS UNAVAILABLE" : isTestAdMode() ? "▶ TEST AD TO RESUME" : "▶ WATCH AD TO RESUME"}
                </Button>
                <div className="flex gap-2">
                  <button
                    onClick={() => setSpectating(true)}
                    className="rounded-full bg-white/10 px-6 py-2 text-sm font-black text-white ring-1 ring-white/25"
                  >
                    👁 SPECTATE
                  </button>
                  <button
                    onClick={respawn}
                    className="rounded-full bg-white/10 px-6 py-2 text-sm font-black text-white ring-1 ring-white/25"
                  >
                    ⟳ PLAY AGAIN
                  </button>
                </div>
              </div>
            )}
            {adNote && <p className="text-[11px] text-yellow-200/80">{adNote}</p>}
            <p className="text-[11px] text-white/90">
              Ad respawn keeps your score, kills and room • Play again resets your score to 0
            </p>
          </div>
        )}
      </div>
    );
  }

  // ---------------- menus ----------------
  return (
    <div
      className={`${shell} flex flex-col items-center p-6`}
      style={{ background: "repeating-conic-gradient(from 0deg at 50% 42%, #2b4d6d 0deg 12deg, #24425e 12deg 24deg)" }}
    >
      <div className="flex w-full max-w-md items-center justify-between">
        <button
          onClick={() => (view === "menu" ? onExit() : view === "lobby" || view === "results" ? doLeave() : setView("menu"))}
          className="rounded-full bg-black/40 px-4 py-2 text-sm font-black text-white ring-1 ring-white/20"
        >
          ← BACK
        </button>
        <h2 className="text-2xl font-black italic text-yellow-300" style={{ WebkitTextStroke: "2px #000" }}>
          CUSTOM ROOM
        </h2>
        <span className="w-16" />
      </div>

      {error && (
        <div className="mt-4 w-full max-w-md rounded-xl bg-red-500/90 px-4 py-2 text-center text-sm font-bold text-white">
          {error}
        </div>
      )}

      {view === "menu" && lastRoom && (
        <button
          onClick={() => {
            setCodeInput(lastRoom);
            setError("");
            setView("join");
          }}
          className="mt-4 rounded-full bg-white/15 px-5 py-2 text-xs font-black text-white ring-1 ring-white/25"
        >
          ↩ REJOIN ROOM {lastRoom}
        </button>
      )}
      {view === "menu" && (
        <div className="mt-10 flex w-full max-w-xs flex-col gap-4">
          <button
            onClick={() => {
              setError("");
              setView("create");
            }}
            className="rounded-2xl bg-gradient-to-b from-yellow-300 to-amber-500 px-6 py-5 text-xl font-black text-white shadow-[0_6px_0_#a16207] ring-2 ring-white/50 active:translate-y-1"
            style={{ WebkitTextStroke: "1px #78350f" }}
          >
            ➕ CREATE ROOM
          </button>
          <button
            onClick={() => {
              setError("");
              setView("join");
            }}
            className="rounded-2xl bg-gradient-to-b from-sky-400 to-blue-600 px-6 py-5 text-xl font-black text-white shadow-[0_6px_0_#1e40af] ring-2 ring-white/50 active:translate-y-1"
            style={{ WebkitTextStroke: "1px #1e3a8a" }}
          >
            🔑 JOIN ROOM
          </button>
          <p className="text-center text-xs text-white/90">
            Play a private match with friends. The host controls the room.
          </p>
        </div>
      )}

      {view === "create" && (
        <div className="mt-8 w-full max-w-xs rounded-3xl bg-black/35 p-5 ring-2 ring-white/15">
          <div className="text-center text-xs font-black tracking-widest text-white/90">MATCH DURATION</div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {([180, 300, 600] as const).map((d) => (
              <button
                key={d}
                onClick={() => setDuration(d)}
                className={`rounded-xl px-2 py-3 text-sm font-black ring-2 ${
                  duration === d ? "bg-yellow-400 text-green-900 ring-white" : "bg-white/10 text-white ring-white/20"
                }`}
              >
                {d / 60} MIN
              </button>
            ))}
          </div>
          <button
            disabled={busy}
            onClick={doCreate}
            className="mt-5 w-full rounded-full bg-green-500 px-6 py-3 font-black text-white shadow-[0_5px_0_#166534] active:translate-y-1 disabled:opacity-60"
          >
            {busy ? "CREATING…" : "CREATE ROOM"}
          </button>
        </div>
      )}

      {view === "join" && (
        <div className="mt-8 w-full max-w-xs rounded-3xl bg-black/35 p-5 ring-2 ring-white/15">
          <div className="text-center text-xs font-black tracking-widest text-white/90">ENTER ROOM CODE</div>
          <input
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))}
            placeholder="ABC123"
            maxLength={6}
            className="mt-3 w-full rounded-xl bg-black/40 px-4 py-3 text-center text-2xl font-black tracking-[0.4em] text-white outline-none ring-2 ring-white/20 placeholder:text-white/90"
          />
          <button
            disabled={busy}
            onClick={doJoin}
            className="mt-5 w-full rounded-full bg-sky-500 px-6 py-3 font-black text-white shadow-[0_5px_0_#1e40af] active:translate-y-1 disabled:opacity-60"
          >
            {busy ? "JOINING…" : "JOIN"}
          </button>
        </div>
      )}

      {view === "lobby" && room && (
        <div className="mt-6 w-full max-w-sm">
          <div className="rounded-3xl bg-black/35 p-5 text-center ring-2 ring-white/15">
            <div className="text-[12px] font-black tracking-widest text-white/90">ROOM CODE</div>
            <div className="mt-1 text-4xl font-black tracking-[0.35em] text-yellow-300">{room.code}</div>
            <div className="mt-3 flex justify-center gap-2">
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(room.code);
                  } catch {
                    /* ignore */
                  }
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                className="rounded-full bg-white/15 px-4 py-2 text-xs font-black text-white ring-1 ring-white/25"
              >
                {copied ? "✓ COPIED" : "📋 COPY"}
              </button>
              <button
                onClick={async () => {
                  const link = `${window.location.origin}/?room=${room.code}`;
                  const text = `Join my snake.io custom match! Room code: ${room.code}\n${link}`;
                  if (navigator.share) {
                    try {
                      await navigator.share({ text });
                      return;
                    } catch {
                      /* ignore */
                    }
                  }
                  try {
                    await navigator.clipboard.writeText(text);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  } catch {
                    /* ignore */
                  }
                }}
                className="rounded-full bg-white/15 px-4 py-2 text-xs font-black text-white ring-1 ring-white/25"
              >
                🔗 SHARE
              </button>
            </div>
            <div className="mt-3 text-xs font-bold text-white/90">
              ⏱ {room.duration_seconds / 60} minute match • {reconnecting ? "reconnecting…" : connected ? "connected" : "connecting…"}
            </div>
          </div>

          <div className="mt-4 rounded-3xl bg-black/35 p-4 ring-2 ring-white/15">
            <div className="mb-2 text-[12px] font-black tracking-widest text-white/90">
              PLAYERS ({players.length}/12)
            </div>
            <div className="space-y-1">
              {players.map((p) => (
                <div
                  key={p.id}
                  className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-bold ${
                    p.is_host ? "bg-yellow-400/20 ring-1 ring-yellow-300/60" : "bg-white/10"
                  }`}
                >
                  <span className="h-3 w-3 rounded-full" style={{ background: p.color }} />
                  <span className="text-white">{p.name}</span>
                  {p.player_id === playerId && <span className="text-[12px] text-white/90">(you)</span>}
                  {p.is_host && <span className="ml-auto text-[12px] font-black text-yellow-300">👑 HOST</span>}
                </div>
              ))}
            </div>
          </div>

          {isHost ? (
            <button
              disabled={busy}
              onClick={doStart}
              className="mt-4 w-full rounded-full bg-green-500 px-6 py-4 text-lg font-black text-white shadow-[0_6px_0_#166534] active:translate-y-1 disabled:opacity-60"
            >
              ▶ START MATCH
            </button>
          ) : (
            <div className="mt-4 rounded-full bg-black/40 px-6 py-4 text-center text-sm font-bold text-white/90">
              Waiting for {room.host_name} to start…
            </div>
          )}
          <button onClick={doLeave} className="mt-3 w-full rounded-full bg-red-500/80 px-6 py-2 text-sm font-black text-white">
            {isHost ? "CLOSE ROOM" : "LEAVE ROOM"}
          </button>
        </div>
      )}

      {view === "results" && (
        <div className="mt-6 w-full max-w-sm">
          <h3 className="text-center text-3xl font-black text-yellow-300 drop-shadow">🏆 FINAL RESULTS</h3>
          <p className="mt-3 text-center font-black text-yellow-200">🪙 +{earnedScoreCoins} SCORE COINS · 5× BONUS</p>
          <div className="mt-4 space-y-2">
            {ranked.map((p, i) => (
              <div
                key={p.id}
                className={`flex items-center gap-3 rounded-2xl px-4 py-3 ring-1 ${
                  i === 0 ? "bg-yellow-400/25 ring-yellow-300/70" : "bg-black/35 ring-white/15"
                }`}
              >
                <span className="w-6 text-lg font-black text-white/80">{i + 1}</span>
                <span className="h-3 w-3 rounded-full" style={{ background: p.color }} />
                <span className="font-black text-white">{p.name}</span>
                {p.player_id === playerId && <span className="text-[12px] text-white/90">(you)</span>}
                <span className="ml-auto font-mono font-black text-yellow-200">{p.score}</span>
                <span className="w-10 text-right font-mono text-red-300">💀{p.kills}</span>
              </div>
            ))}
          </div>
          <div className="mt-5 flex gap-2">
            {isHost && (
              <button
                disabled={busy}
                onClick={doRematch}
                className="flex-1 rounded-full bg-green-500 px-6 py-3 font-black text-white shadow-[0_5px_0_#166534] active:translate-y-1"
              >
                ⟳ REMATCH
              </button>
            )}
            <button onClick={doLeave} className="flex-1 rounded-full bg-red-500 px-6 py-3 font-black text-white shadow-[0_5px_0_#991b1b] active:translate-y-1">
              EXIT
            </button>
          </div>
          {!isHost && <p className="mt-3 text-center text-xs text-white/90">Waiting for the host to start a rematch…</p>}
        </div>
      )}
    </div>
  );
}
