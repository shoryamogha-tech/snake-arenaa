import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Slither Clone — Multiplayer-style Snake Game" },
      {
        name: "description",
        content:
          "Play a slither-style snake game in your browser. Eat glowing orbs, grow longer, and outmaneuver rival snakes.",
      },
      { property: "og:title", content: "Slither Clone — Snake Game" },
      {
        property: "og:description",
        content: "Eat orbs, grow, and dodge enemies in this browser snake game.",
      },
    ],
  }),
  component: Game,
});

type Vec = { x: number; y: number };
type Snake = {
  segments: Vec[];
  angle: number;
  targetAngle: number;
  speed: number;
  color: string;
  glow: string;
  size: number;
  length: number;
  boosting: boolean;
  alive: boolean;
  isPlayer?: boolean;
  ai?: { changeIn: number };
};
type Food = { x: number; y: number; r: number; color: string; value: number };

const WORLD = 4000;
const BASE_SPEED = 2.4;
const BOOST_SPEED = 4.4;
const SEG_SPACING = 6;
const START_LEN = 30;

function rand(a: number, b: number) {
  return a + Math.random() * (b - a);
}
const COLORS = [
  ["#22d3ee", "#0ea5b7"],
  ["#f472b6", "#db2777"],
  ["#facc15", "#ca8a04"],
  ["#a78bfa", "#7c3aed"],
  ["#34d399", "#059669"],
  ["#fb7185", "#e11d48"],
  ["#60a5fa", "#2563eb"],
];

function makeSnake(isPlayer: boolean, color?: [string, string]): Snake {
  const [c, g] = color ?? COLORS[Math.floor(Math.random() * COLORS.length)];
  const x = rand(400, WORLD - 400);
  const y = rand(400, WORLD - 400);
  const segs: Vec[] = [];
  for (let i = 0; i < START_LEN; i++) segs.push({ x: x - i * SEG_SPACING, y });
  return {
    segments: segs,
    angle: 0,
    targetAngle: 0,
    speed: BASE_SPEED,
    color: c,
    glow: g,
    size: 8,
    length: START_LEN,
    boosting: false,
    alive: true,
    isPlayer,
    ai: isPlayer ? undefined : { changeIn: 0 },
  };
}

function Game() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [score, setScore] = useState(0);
  const [dead, setDead] = useState(false);
  const [started, setStarted] = useState(false);
  const stateRef = useRef<{
    player: Snake;
    enemies: Snake[];
    food: Food[];
    mouse: Vec;
    boost: boolean;
    cam: Vec;
    highScore: number;
  } | null>(null);

  useEffect(() => {
    if (!started) return;
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    let raf = 0;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener("resize", resize);

    const player = makeSnake(true, ["#22d3ee", "#0ea5b7"]);
    const enemies: Snake[] = [];
    for (let i = 0; i < 12; i++) enemies.push(makeSnake(false));
    const food: Food[] = [];
    for (let i = 0; i < 500; i++) {
      food.push({
        x: rand(0, WORLD),
        y: rand(0, WORLD),
        r: rand(3, 5),
        color: COLORS[Math.floor(Math.random() * COLORS.length)][0],
        value: 1,
      });
    }
    const highScore = Number(localStorage.getItem("slitherHigh") || 0);
    stateRef.current = {
      player,
      enemies,
      food,
      mouse: { x: 0, y: 0 },
      boost: false,
      cam: { x: player.segments[0].x, y: player.segments[0].y },
      highScore,
    };

    const onMove = (e: MouseEvent) => {
      stateRef.current!.mouse = { x: e.clientX, y: e.clientY };
    };
    const onDown = () => (stateRef.current!.boost = true);
    const onUp = () => (stateRef.current!.boost = false);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("mouseup", onUp);

    const dropFood = (s: Snake) => {
      for (let i = 0; i < s.segments.length; i += 3) {
        food.push({
          x: s.segments[i].x + rand(-8, 8),
          y: s.segments[i].y + rand(-8, 8),
          r: rand(4, 7),
          color: s.color,
          value: 3,
        });
      }
    };

    const updateSnake = (s: Snake, dt: number) => {
      if (!s.alive) return;
      // steer
      let d = s.targetAngle - s.angle;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      const turn = 0.08;
      s.angle += Math.max(-turn, Math.min(turn, d));

      s.speed = s.boosting && s.length > START_LEN ? BOOST_SPEED : BASE_SPEED;

      const head = s.segments[0];
      const nx = head.x + Math.cos(s.angle) * s.speed;
      const ny = head.y + Math.sin(s.angle) * s.speed;
      s.segments.unshift({ x: nx, y: ny });

      // follow spacing — trim tail
      while (s.segments.length > s.length) s.segments.pop();

      // boost drains length
      if (s.boosting && s.length > START_LEN) {
        if (Math.random() < 0.08) {
          s.length -= 1;
          const tail = s.segments[s.segments.length - 1];
          food.push({
            x: tail.x,
            y: tail.y,
            r: 5,
            color: s.color,
            value: 2,
          });
        }
      }

      // wall
      if (nx < 0 || ny < 0 || nx > WORLD || ny > WORLD) {
        s.alive = false;
        dropFood(s);
      }
    };

    const aiSteer = (s: Snake) => {
      if (!s.ai) return;
      s.ai.changeIn -= 1;
      const head = s.segments[0];
      // find nearest food
      let best: Food | null = null;
      let bestD = 300 * 300;
      for (const f of food) {
        const dx = f.x - head.x;
        const dy = f.y - head.y;
        const d = dx * dx + dy * dy;
        if (d < bestD) {
          bestD = d;
          best = f;
        }
      }
      if (best) {
        s.targetAngle = Math.atan2(best.y - head.y, best.x - head.x);
      } else if (s.ai.changeIn <= 0) {
        s.targetAngle = rand(-Math.PI, Math.PI);
        s.ai.changeIn = 120;
      }
      // avoid walls
      const margin = 200;
      if (head.x < margin) s.targetAngle = 0;
      else if (head.x > WORLD - margin) s.targetAngle = Math.PI;
      if (head.y < margin) s.targetAngle = Math.PI / 2;
      else if (head.y > WORLD - margin) s.targetAngle = -Math.PI / 2;
      s.boosting = false;
    };

    const eatCheck = (s: Snake) => {
      if (!s.alive) return;
      const head = s.segments[0];
      const range = s.size + 12;
      for (let i = food.length - 1; i >= 0; i--) {
        const f = food[i];
        const dx = f.x - head.x;
        const dy = f.y - head.y;
        if (dx * dx + dy * dy < range * range) {
          s.length += f.value;
          s.size = Math.min(22, 8 + s.length / 40);
          food.splice(i, 1);
        }
      }
    };

    const collisionCheck = () => {
      const all = [player, ...enemies];
      for (const s of all) {
        if (!s.alive) continue;
        const head = s.segments[0];
        for (const other of all) {
          if (other === s || !other.alive) continue;
          for (let i = 4; i < other.segments.length; i += 2) {
            const seg = other.segments[i];
            const dx = seg.x - head.x;
            const dy = seg.y - head.y;
            const r = s.size + other.size;
            if (dx * dx + dy * dy < r * r) {
              s.alive = false;
              dropFood(s);
              break;
            }
          }
          if (!s.alive) break;
        }
      }
    };

    const drawGrid = (cam: Vec) => {
      const step = 100;
      ctx.strokeStyle = "rgba(255,255,255,0.04)";
      ctx.lineWidth = 1;
      const startX = -((cam.x - canvas.width / 2) % step);
      const startY = -((cam.y - canvas.height / 2) % step);
      ctx.beginPath();
      for (let x = startX; x < canvas.width; x += step) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, canvas.height);
      }
      for (let y = startY; y < canvas.height; y += step) {
        ctx.moveTo(0, y);
        ctx.lineTo(canvas.width, y);
      }
      ctx.stroke();
    };

    const drawSnake = (s: Snake, cam: Vec) => {
      if (!s.alive) return;
      const offX = canvas.width / 2 - cam.x;
      const offY = canvas.height / 2 - cam.y;

      // glow
      ctx.shadowBlur = s.boosting ? 30 : 14;
      ctx.shadowColor = s.glow;

      for (let i = s.segments.length - 1; i >= 0; i--) {
        const seg = s.segments[i];
        const t = 1 - i / s.segments.length;
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(seg.x + offX, seg.y + offY, s.size * (0.85 + t * 0.15), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.shadowBlur = 0;

      // eyes
      const head = s.segments[0];
      const hx = head.x + offX;
      const hy = head.y + offY;
      const ex = Math.cos(s.angle + Math.PI / 2) * s.size * 0.5;
      const ey = Math.sin(s.angle + Math.PI / 2) * s.size * 0.5;
      const fx = Math.cos(s.angle) * s.size * 0.4;
      const fy = Math.sin(s.angle) * s.size * 0.4;
      for (const sign of [1, -1]) {
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(hx + ex * sign + fx, hy + ey * sign + fy, s.size * 0.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#000";
        ctx.beginPath();
        ctx.arc(
          hx + ex * sign + fx + Math.cos(s.angle) * 1.5,
          hy + ey * sign + fy + Math.sin(s.angle) * 1.5,
          s.size * 0.18,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    };

    let last = performance.now();
    const loop = (t: number) => {
      const dt = Math.min(32, t - last);
      last = t;
      const st = stateRef.current!;

      // player target angle
      const dx = st.mouse.x - canvas.width / 2;
      const dy = st.mouse.y - canvas.height / 2;
      st.player.targetAngle = Math.atan2(dy, dx);
      st.player.boosting = st.boost;

      for (const e of st.enemies) aiSteer(e);
      updateSnake(st.player, dt);
      for (const e of st.enemies) updateSnake(e, dt);

      eatCheck(st.player);
      for (const e of st.enemies) eatCheck(e);
      collisionCheck();

      // respawn dead enemies
      for (let i = 0; i < st.enemies.length; i++) {
        if (!st.enemies[i].alive) st.enemies[i] = makeSnake(false);
      }
      // keep food topped up
      while (food.length < 500) {
        food.push({
          x: rand(0, WORLD),
          y: rand(0, WORLD),
          r: rand(3, 5),
          color: COLORS[Math.floor(Math.random() * COLORS.length)][0],
          value: 1,
        });
      }

      // camera
      const head = st.player.segments[0];
      st.cam.x += (head.x - st.cam.x) * 0.15;
      st.cam.y += (head.y - st.cam.y) * 0.15;

      // render
      ctx.fillStyle = "#050814";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      drawGrid(st.cam);

      // world border
      const offX = canvas.width / 2 - st.cam.x;
      const offY = canvas.height / 2 - st.cam.y;
      ctx.strokeStyle = "rgba(255,80,120,0.6)";
      ctx.lineWidth = 4;
      ctx.strokeRect(offX, offY, WORLD, WORLD);

      // food
      for (const f of food) {
        const fx = f.x + offX;
        const fy = f.y + offY;
        if (fx < -20 || fy < -20 || fx > canvas.width + 20 || fy > canvas.height + 20) continue;
        ctx.shadowBlur = 10;
        ctx.shadowColor = f.color;
        ctx.fillStyle = f.color;
        ctx.beginPath();
        ctx.arc(fx, fy, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.shadowBlur = 0;

      for (const e of st.enemies) drawSnake(e, st.cam);
      drawSnake(st.player, st.cam);

      setScore(st.player.length - START_LEN);

      if (!st.player.alive) {
        const s = st.player.length - START_LEN;
        if (s > st.highScore) {
          st.highScore = s;
          localStorage.setItem("slitherHigh", String(s));
        }
        setDead(true);
        return;
      }

      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("mouseup", onUp);
    };
  }, [started]);

  const restart = () => {
    setDead(false);
    setStarted(false);
    setTimeout(() => setStarted(true), 50);
  };

  const high = typeof window !== "undefined" ? Number(localStorage.getItem("slitherHigh") || 0) : 0;

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#050814] text-white">
      <canvas ref={canvasRef} className="block h-full w-full cursor-crosshair" />

      {started && !dead && (
        <div className="pointer-events-none absolute left-4 top-4 rounded-lg bg-black/40 px-4 py-2 backdrop-blur">
          <div className="text-xs uppercase tracking-widest text-cyan-300">Length</div>
          <div className="text-2xl font-bold">{score}</div>
          <div className="mt-1 text-[10px] text-white/60">Best: {high}</div>
        </div>
      )}
      {started && !dead && (
        <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-black/40 px-4 py-2 text-xs text-white/70 backdrop-blur">
          Move: mouse · Boost: hold left click
        </div>
      )}

      {!started && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 bg-gradient-to-br from-[#050814] via-[#0a1030] to-[#050814]">
          <h1 className="bg-gradient-to-r from-cyan-300 via-fuchsia-400 to-yellow-300 bg-clip-text text-6xl font-black tracking-tight text-transparent">
            SLITHER
          </h1>
          <p className="max-w-md text-center text-white/70">
            Eat glowing orbs to grow. Cross another snake and you're done. Hold click to boost —
            it costs length.
          </p>
          <button
            onClick={() => setStarted(true)}
            className="rounded-full bg-cyan-400 px-8 py-3 font-bold text-slate-900 shadow-[0_0_40px_rgba(34,211,238,0.6)] transition hover:scale-105 hover:bg-cyan-300"
          >
            PLAY
          </button>
          {high > 0 && <div className="text-sm text-white/50">Best length: {high}</div>}
        </div>
      )}

      {dead && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black/70 backdrop-blur">
          <h2 className="text-5xl font-black text-red-400">You died</h2>
          <p className="text-lg text-white/80">Length: {score}</p>
          <button
            onClick={restart}
            className="rounded-full bg-cyan-400 px-8 py-3 font-bold text-slate-900 transition hover:bg-cyan-300"
          >
            Play again
          </button>
        </div>
      )}
    </div>
  );
}
