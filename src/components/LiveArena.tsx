import { useEffect, useRef, useState } from "react";
import { ArrowLeft, RotateCcw, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LiveConnection, liveServerUrl, shouldFallbackToPractice, type LiveConnectionStatus } from "@/lib/game/liveConnection";
import { LIVE_RULES, turnTowards, type LiveResult, type LiveSnapshot, type LiveSnake } from "@/lib/game/liveProtocol";
import { drawArenaFood, foodMouthPosition, FOOD_RULES } from "@/lib/game/food";
import { drawSkinSegment } from "@/lib/game/skinTexture";
import { drawAvatarCharm } from "@/lib/game/avatarCharm";
import { playSfx } from "@/lib/sfx";

type Props = { nickname: string; profileKey: string; color: string; glow: string; avatar: string; effectId: string; soundVol: number; onExit: () => void; onPractice: () => void };
type Predicted = { x: number; y: number; angle: number; generation: number };
export default function LiveArena(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef<LiveSnapshot | undefined>(undefined);
  const previous = useRef<LiveSnapshot | undefined>(undefined);
  const received = useRef(0);
  const playerId = useRef("");
  const connection = useRef<LiveConnection | undefined>(undefined);
  const input = useRef({ heading: 0, boost: false });
  const joystickKnob = useRef<HTMLSpanElement>(null);
  const onPracticeRef = useRef(props.onPractice);
  onPracticeRef.current = props.onPractice;
  const predicted = useRef<Predicted | undefined>(undefined);
  const camera = useRef({ x: 0, y: 0 });
  const joystick = useRef<{ id: number; x: number; y: number } | null>(null);
  const [snapshot, setSnapshot] = useState<LiveSnapshot>();
  const [status, setStatus] = useState<LiveConnectionStatus>("CONNECTING");
  const statusRef = useRef(status);
  const [boost, setBoost] = useState(false);
  const [result, setResult] = useState<LiveResult>();
  const url = liveServerUrl();

  useEffect(() => {
    if (!url || !props.profileKey) { onPracticeRef.current(); return; }
    let alive = true;
    let fallbackStarted = false;
    let fallbackTimer: ReturnType<typeof setTimeout> | undefined;
    const fallbackToPractice = () => {
      if (!alive || fallbackStarted) return;
      fallbackStarted = true;
      if (fallbackTimer) clearTimeout(fallbackTimer);
      onPracticeRef.current();
    };
    const clearFallbackTimer = () => {
      if (fallbackTimer) clearTimeout(fallbackTimer);
      fallbackTimer = undefined;
    };
    const colors = { color: /^#[\da-f]{6}$/i.test(props.color) ? props.color : "#22c55e", glow: /^#[\da-f]{6}$/i.test(props.glow) ? props.glow : "#a3e635" };
    const client = new LiveConnection({ url, name: (props.nickname.trim() || "Player").slice(0, 16), profileKey: props.profileKey,
      cosmetics: { ...colors, avatar: props.avatar.slice(0, 12), effect: props.effectId },
      onStatus: value => {
        if (!alive) return;
        statusRef.current = value; setStatus(value);
        if (value !== "LIVE") { input.current.boost = false; setBoost(false); }
        if (shouldFallbackToPractice(value)) fallbackToPractice();
        else if (value === "CONNECTING" || value === "RECONNECTING") {
          fallbackTimer ??= setTimeout(fallbackToPractice, 5000);
        } else clearFallbackTimer();
      },
      onState: (state, id) => {
        if (!alive) return;
        const old = latest.current?.snakes.find(s => s.id === id), own = state.snakes.find(s => s.id === id);
        previous.current = latest.current; latest.current = state; playerId.current = id; received.current = performance.now();
        if (own && (!predicted.current || predicted.current.generation !== own.generation)) {
          predicted.current = { x: own.x, y: own.y, angle: own.angle, generation: own.generation };
          camera.current = { x: own.x, y: own.y }; input.current.heading = own.angle; setResult(undefined);
        }
        if (old?.alive && own && !own.alive) { playSfx("death", props.soundVol); input.current.boost = false; setBoost(false); }
        if (old && !old.alive && own?.alive) playSfx("respawn", props.soundVol);
        if (old && own && own.score > old.score) playSfx("eat", props.soundVol);
        setSnapshot(state);
      },
      onResult: value => {
        if (!alive) return; setResult(value);
        // Retain signed receipts, never award unverified wallet balance from JS.
        try {
          const pending: LiveResult[] = JSON.parse(localStorage.getItem("snakearenaPendingLiveResults") ?? "[]");
          localStorage.setItem("snakearenaPendingLiveResults", JSON.stringify([...pending.filter(p => p.id !== value.id), value].slice(-20)));
        } catch { /* storage may be unavailable */ }
      },
    });
    connection.current = client; client.connect();
    return () => { alive = false; clearFallbackTimer(); client.close(); connection.current = undefined; };
  }, [url, props.profileKey, props.nickname, props.color, props.glow, props.avatar, props.effectId, props.soundVol]);

  useEffect(() => {
    const el = canvas.current, ctx = el?.getContext("2d"); if (!el || !ctx) return;
    const tokens = getComputedStyle(document.documentElement);
    const palette = Object.fromEntries(["grass", "grass-light", "boundary", "pupil", "hud", "hud-border"].map(k => [k, tokens.getPropertyValue(`--arena-${k}`).trim()]));
    const textColor = tokens.getPropertyValue("--cosmetic-text").trim();
    let width = 0, height = 0, frame = 0, last = performance.now();
    const resize = () => {
      width = el.clientWidth; height = el.clientHeight;
      const dpr = Math.min(devicePixelRatio || 1, 1.25); el.width = Math.round(width * dpr); el.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize(); const observer = new ResizeObserver(resize); observer.observe(el);
    const draw = (now: number) => {
      const dt = Math.min(.032, (now - last) / 1000); last = now;
      ctx.fillStyle = palette.grass; ctx.fillRect(0, 0, width, height);
      const state = latest.current, own = state?.snakes.find(s => s.id === playerId.current);
      const before = previous.current;
      const delay = Math.min(1, (now - received.current) / LIVE_RULES.snapshotMs);
      if (state && own) {
        let p = predicted.current;
        if (!p) { p = { x: own.x, y: own.y, angle: own.angle, generation: own.generation }; predicted.current = p; }
        if (own.alive && statusRef.current === "LIVE") {
          p.angle = turnTowards(p.angle, input.current.heading, dt);
          const speed = (input.current.boost && own.length > LIVE_RULES.startLength ? LIVE_RULES.boostSpeed : LIVE_RULES.speed) * (own.powers.speed ? 1.35 : 1);
          p.x += Math.cos(p.angle) * speed * dt; p.y += Math.sin(p.angle) * speed * dt;
          // Compare to a short bounded projection, not the old snapshot position.
          const age = Math.min(.15, (now - received.current) / 1000);
          const authoritativeSpeed = (own.boosting ? LIVE_RULES.boostSpeed : LIVE_RULES.speed) * (own.powers.speed ? 1.35 : 1);
          const tx = own.x + Math.cos(own.angle) * authoritativeSpeed * age, ty = own.y + Math.sin(own.angle) * authoritativeSpeed * age;
          const correction = 1 - Math.exp(-dt * 7);
          p.x += (tx - p.x) * correction; p.y += (ty - p.y) * correction;
          connection.current?.input(input.current.heading, input.current.boost);
        }
        const cameraBlend = 1 - Math.exp(-dt * 12);
        camera.current.x += (p.x - camera.current.x) * cameraBlend; camera.current.y += (p.y - camera.current.y) * cameraBlend;
        const scale = 1 / LIVE_RULES.viewScale;
        const toScreen = (x: number, y: number) => ({ x: width / 2 + (x - camera.current.x) * scale, y: height / 2 + (y - camera.current.y) * scale });
        const center = toScreen(0, 0);
        ctx.save(); ctx.beginPath(); ctx.arc(center.x, center.y, LIVE_RULES.radius * scale, 0, Math.PI * 2); ctx.clip();
        const cell = 100 * scale, sx = ((center.x % cell) + cell) % cell - cell, sy = ((center.y % cell) + cell) % cell - cell;
        ctx.fillStyle = palette["grass-light"];
        for (let x = sx, i = Math.floor(-camera.current.x / 100); x < width; x += cell, i++) for (let y = sy, j = Math.floor(-camera.current.y / 100); y < height; y += cell, j++) if ((i + j) % 2 === 0) ctx.fillRect(x, y, cell, cell);
        const foodTarget = { ...p, alive: own.alive };
        for (const f of state.food) {
          const original = toScreen(f.x, f.y);
          if (original.x < -120 || original.x > width + 120 || original.y < -120 || original.y > height + 120) continue;
          const rule = FOOD_RULES[f.kind];
          const visual = foodMouthPosition({ ...f, r: rule.radius }, foodTarget);
          const at = toScreen(visual.x, visual.y); if (at.x < -20 || at.x > width + 20 || at.y < -20 || at.y > height + 20) continue;
          drawArenaFood(ctx, { ...f, r: rule.radius, color: f.kind === "iceCream" ? colors.foodIce : f.kind === "burger" ? colors.foodBurger : colors.foodPizza }, at.x, at.y);
        }
        for (const power of state.powers) {
          const at = toScreen(power.x, power.y); if (at.x < -30 || at.x > width + 30 || at.y < -30 || at.y > height + 30) continue;
          ctx.font = "20px sans-serif"; ctx.textAlign = "center"; ctx.fillText(power.kind === "speed" ? "⚡" : power.kind === "magnet" ? "🧲" : "🛡️", at.x, at.y);
        }
        const oldById = new Map(before?.snakes.map(s => [s.id, s]));
        for (const s of state.snakes) {
          if (!s.alive) continue;
          const old = oldById.get(s.id);
          let hx = s.x, hy = s.y;
          if (s.id === own.id) { hx = p.x; hy = p.y; }
          else if (old?.generation === s.generation) { hx = old.x + (s.x - old.x) * delay; hy = old.y + (s.y - old.y) * delay; }
          const head = toScreen(hx, hy);
          const radius = Math.min(22, 11 + s.score / 400) * scale;
          for (let i = s.segments.length - 1; i >= 0; i -= 2) {
            const seg = s.segments[i];
            const older = old?.generation === s.generation ? old.segments[i] : undefined;
            const blendX = older ? older[0] + (seg[0] - older[0]) * delay : seg[0];
            const blendY = older ? older[1] + (seg[1] - older[1]) * delay : seg[1];
            const at = toScreen(i === 0 ? hx : blendX, i === 0 ? hy : blendY);
            if (at.x < -30 || at.x > width + 30 || at.y < -30 || at.y > height + 30) continue;
            drawSkinSegment(ctx, at.x, at.y, radius, s.color, s.glow, i);
          }
          const angle = s.id === own.id ? p.angle : s.angle;
          for (const side of [-1, 1]) {
            const eye = { x: head.x + Math.cos(angle) * radius * .6 + Math.cos(angle + Math.PI / 2) * side * radius * .45,
              y: head.y + Math.sin(angle) * radius * .6 + Math.sin(angle + Math.PI / 2) * side * radius * .45 };
            ctx.fillStyle = textColor; ctx.beginPath(); ctx.arc(eye.x, eye.y, radius * .36, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = palette.pupil; ctx.beginPath(); ctx.arc(eye.x + Math.cos(angle), eye.y + Math.sin(angle), radius * .17, 0, Math.PI * 2); ctx.fill();
          }
          if (s.shield > 0 || s.powers.shield > 0) { ctx.strokeStyle = textColor; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(head.x, head.y, radius + 5, 0, Math.PI * 2); ctx.stroke(); }
          if (s.effect !== "none") {
            ctx.strokeStyle = s.glow; ctx.globalAlpha = .25 + .15 * Math.sin(now / 160); ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(head.x, head.y, radius + 8, now / 300, now / 300 + Math.PI); ctx.stroke(); ctx.globalAlpha = 1;
          }
          ctx.fillStyle = textColor; ctx.textAlign = "center"; ctx.font = "bold 10px sans-serif";
          ctx.fillText(`${s.name}${s.bot ? " · BOT" : ""}`, head.x, head.y + (s.avatar ? radius + 18 : -radius - 12));
          drawAvatarCharm(ctx, `${s.id}:${s.generation}`, s.avatar, head.x, head.y, radius, angle, now, s.glow);
        }
        ctx.restore();
        ctx.strokeStyle = palette.boundary; ctx.globalAlpha = .65 + Math.sin(now / 350) * .2; ctx.lineWidth = 7;
        ctx.beginPath(); ctx.arc(center.x, center.y, LIVE_RULES.radius * scale, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
        // Lightweight tactical radar, with honest human/bot marker shapes.
        const radarX = width - 56, radarY = height - 154, radarR = 40;
        ctx.fillStyle = palette.hud; ctx.beginPath(); ctx.arc(radarX, radarY, radarR, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = palette["hud-border"]; ctx.stroke();
        for (const s of state.snakes) if (s.alive) {
          ctx.fillStyle = s.id === own.id ? textColor : s.color;
          const x = radarX + s.x / LIVE_RULES.radius * (radarR - 4), y = radarY + s.y / LIVE_RULES.radius * (radarR - 4);
          if (s.bot) ctx.fillRect(x - 1.5, y - 1.5, 3, 3); else { ctx.beginPath(); ctx.arc(x, y, s.id === own.id ? 3 : 2, 0, Math.PI * 2); ctx.fill(); }
        }
      }
      frame = requestAnimationFrame(draw);
    };
    const colors = {
      foodIce: tokens.getPropertyValue("--food-ice").trim() || textColor,
      foodBurger: tokens.getPropertyValue("--food-burger").trim() || textColor,
      foodPizza: tokens.getPropertyValue("--food-pizza").trim() || textColor,
    };
    frame = requestAnimationFrame(draw);
    const keydown = (e: KeyboardEvent) => { if (e.code === "Space") { e.preventDefault(); input.current.boost = true; setBoost(true); } };
    const keyup = (e: KeyboardEvent) => { if (e.code === "Space") { input.current.boost = false; setBoost(false); } };
    const release = () => { input.current.boost = false; setBoost(false); joystick.current = null; if (joystickKnob.current) joystickKnob.current.style.transform = "translate3d(0, 0, 0)"; };
    window.addEventListener("keydown", keydown); window.addEventListener("keyup", keyup); window.addEventListener("blur", release); document.addEventListener("visibilitychange", release);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); window.removeEventListener("keydown", keydown); window.removeEventListener("keyup", keyup); window.removeEventListener("blur", release); document.removeEventListener("visibilitychange", release); };
  }, []);
  const own = snapshot?.snakes.find(s => s.id === playerId.current);
  const rankings = [...(snapshot?.snakes ?? [])].sort((a, b) => b.score - a.score || b.kills - a.kills || a.id.localeCompare(b.id)).slice(0, 3);
  const steer = (x: number, y: number) => { const rect = canvas.current?.getBoundingClientRect(); if (rect) input.current.heading = Math.atan2(y - rect.top - rect.height / 2, x - rect.left - rect.width / 2); };
  return <section className="online-arena" aria-label="Public multiplayer arena">
    <canvas ref={canvas} className="online-canvas" onPointerMove={e => { if (e.pointerType === "mouse") steer(e.clientX, e.clientY); }} onPointerDown={e => { if (e.pointerType !== "mouse") steer(e.clientX, e.clientY); }} />
    <div className="online-toolbar"><Button size="icon" variant="ghost" aria-label="Exit public match" title="Exit public match" onClick={props.onExit}><ArrowLeft size={18} /></Button><div><strong>SNAKE ARENA</strong><span aria-live="polite">{status}</span></div></div>
    <aside className="online-ranking"><h2>TOP 3</h2><ol>{rankings.map((s, i) => <li key={s.id} data-self={s.id === own?.id}><b>{i + 1}</b><span>{s.name}<small>{s.bot ? `BOT · ${s.difficulty}` : "PLAYER"}</small></span><b>{s.score}</b></li>)}</ol>{own && <div className="online-ranking-self"><span>YOU</span><b>{own.score}</b></div>}</aside>
    <div className="online-score"><strong>{own?.score ?? 0}</strong><span>SCORE · {own?.kills ?? 0} KILLS</span>{own && own.powers.magnet > 0 && <span role="status">🧲 MAGNET {Math.ceil(own.powers.magnet)}s</span>}</div>
    <div className="online-joystick" role="slider" tabIndex={0} aria-label="Steering joystick" aria-valuemin={-180} aria-valuemax={180} aria-valuenow={Math.round(input.current.heading * 180 / Math.PI)}
      onKeyDown={e => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); input.current.heading = Math.atan2(Math.sin(input.current.heading + (e.key === "ArrowLeft" ? -.15 : .15)), Math.cos(input.current.heading + (e.key === "ArrowLeft" ? -.15 : .15))); } }}
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); const r = e.currentTarget.getBoundingClientRect(); joystick.current = { id: e.pointerId, x: r.left + r.width / 2, y: r.top + r.height / 2 }; }}
      onPointerMove={e => {
        const j = joystick.current;
        if (j?.id !== e.pointerId) return;
        const dx = e.clientX - j.x, dy = e.clientY - j.y, distance = Math.hypot(dx, dy);
        if (distance > 8) input.current.heading = Math.atan2(dy, dx);
        const radius = Math.max(0, (e.currentTarget.clientWidth - 40) / 2);
        const scale = distance > radius && distance > 0 ? radius / distance : 1;
        if (joystickKnob.current) joystickKnob.current.style.transform = `translate3d(${dx * scale}px, ${dy * scale}px, 0)`;
      }}
      onPointerUp={() => { joystick.current = null; if (joystickKnob.current) joystickKnob.current.style.transform = "translate3d(0, 0, 0)"; }}
      onPointerCancel={() => { joystick.current = null; if (joystickKnob.current) joystickKnob.current.style.transform = "translate3d(0, 0, 0)"; }}><span ref={joystickKnob} /></div>
    <Button className="online-boost" aria-label="Boost" title="Boost" aria-pressed={boost} disabled={!own?.alive || status !== "LIVE"}
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); input.current.boost = true; setBoost(true); }} onPointerUp={() => { input.current.boost = false; setBoost(false); }} onPointerCancel={() => { input.current.boost = false; setBoost(false); }}><Zap /></Button>
    {(status === "CONNECTING" || status === "MATCHMAKING" || status === "RECONNECTING" || (own && !own.alive)) && <div className="online-overlay"><div className="online-dialog">
      <h2>{own && !own.alive ? "GAME OVER" : status === "MATCHMAKING" ? "FINDING A MATCH" : status === "RECONNECTING" ? "RECONNECTING" : "CONNECTING"}</h2>
      <p>{own && !own.alive ? `Score ${own.score} · ${own.kills} kills${result ? " · Result recorded" : ""}` : status === "RECONNECTING" ? "Restoring your match…" : "Joining the arena…"}</p>
      {own && !own.alive && status === "LIVE" && <Button onClick={() => connection.current?.respawn()}><RotateCcw size={16} /> PLAY AGAIN</Button>}
      <Button variant="ghost" onClick={props.onExit}>BACK TO HOME</Button>
    </div></div>}
  </section>;
}