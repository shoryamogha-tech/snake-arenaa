import { useEffect, useRef, useState } from "react";
import { ArrowLeft, RotateCcw, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { drawArenaFood, foodMouthPosition, FOOD_RULES } from "@/lib/game/food";
import { drawSkinSegment } from "@/lib/game/skinTexture";
import { ONLINE_RULES, onlineSnapshotSchema, topOnlinePlayers, type OnlineSnapshot } from "@/lib/game/online";
import { playSfx } from "@/lib/sfx";

type Props = { nickname: string; color: string; glow: string; soundVol: number; onExit: () => void };
export default function OnlineArena({ nickname, color, glow, soundVol, onExit }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef<OnlineSnapshot | null>(null);
  const previous = useRef<OnlineSnapshot | null>(null);
  const received = useRef(0);
  const input = useRef({ heading: 0, boost: false });
  const reconnect = useRef<() => void>(() => {});
  const action = useRef<"poll" | "respawn">("poll");
  const aliveBefore = useRef(true);
  const joystick = useRef<{ id: number; x: number; y: number } | null>(null);
  const [snapshot, setSnapshot] = useState<OnlineSnapshot | null>(null);
  const [status, setStatus] = useState("CONNECTING");
  const [failure, setFailure] = useState(false);
  const [boost, setBoost] = useState(false);
  const [stick, setStick] = useState({ x: 0, y: 0 });

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    let ownToken: string | null = null;
    const accept = (next: OnlineSnapshot) => {
      previous.current = latest.current;
      latest.current = next;
      received.current = performance.now();
      setSnapshot(next);
      const player = next.state.snakes.find(s => s.id === next.playerId);
      if (player && aliveBefore.current && !player.alive) playSfx("death", soundVol);
      if (player && !aliveBefore.current && player.alive) playSfx("respawn", soundVol);
      aliveBefore.current = player?.alive ?? true;
    };
    const poll = async () => {
      if (stopped || !ownToken) return;
      const start = performance.now();
      const requestedAction = action.current;
      try {
        const { data, error } = await supabase.rpc("online_sync", { _token: ownToken, _heading: input.current.heading, _boost: input.current.boost, _action: requestedAction });
        if (stopped) return;
        if (error) throw error;
        accept(onlineSnapshotSchema.parse(data));
        if (action.current === requestedAction) action.current = "poll";
        failures = 0;
        setStatus("LIVE");
      } catch {
        if (stopped) return;
        failures++;
        input.current.boost = false;
        setBoost(false);
        setStatus("RECONNECTING");
        if (failures >= 5) { setFailure(true); setStatus("CONNECTION LOST"); return; }
      }
      if (!stopped) timer = setTimeout(poll, failures ? Math.min(3000, 400 * failures) : Math.max(30, 100 - (performance.now() - start)));
    };
    const join = async () => {
      setFailure(false);
      setStatus("CONNECTING");
      try {
        const { data, error } = await supabase.rpc("online_join", { _name: (nickname.trim() || "Player").slice(0, 16), _color: /^#[a-f\d]{6}$/i.test(color) ? color : "#22c55e" });
        if (error) throw error;
        const next = onlineSnapshotSchema.parse(data);
        if (!next.token) throw new Error("No session");
        ownToken = next.token;
        if (stopped) { await supabase.rpc("online_sync", { _token: ownToken, _heading: 0, _boost: false, _action: "leave" }); return; }
        input.current.heading = next.state.snakes.find(s => s.id === next.playerId)?.angle ?? 0;
        // Do not retain the session capability in render state or diagnostics.
        accept({ ...next, token: undefined });
        await poll();
      } catch {
        if (!stopped) { setFailure(true); setStatus("UNABLE TO CONNECT"); }
      }
    };
    reconnect.current = () => {
      failures = 0;
      setFailure(false);
      setStatus("RECONNECTING");
      if (ownToken) void poll(); else void join();
    };
    void join();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      if (ownToken) void supabase.rpc("online_sync", { _token: ownToken, _heading: 0, _boost: false, _action: "leave" });
      reconnect.current = () => {};
    };
  }, [nickname, color, soundVol]);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    let frame = 0;
    let width = 0; let height = 0;
    const observer = new ResizeObserver(() => {
      width = el.clientWidth; height = el.clientHeight;
      const dpr = Math.min(window.devicePixelRatio, 2);
      el.width = Math.round(width * dpr); el.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    });
    observer.observe(el);
    const css = getComputedStyle(el);
    const background = css.getPropertyValue("--arena-grass").trim();
    const grid = css.getPropertyValue("--arena-grass-light").trim();
    const danger = css.getPropertyValue("--arena-danger").trim();
    const pupil = css.getPropertyValue("--arena-pupil").trim();
    const text = css.getPropertyValue("--cosmetic-text").trim();
    const boundary = css.getPropertyValue("--arena-boundary").trim();
    const render = () => {
      ctx.fillStyle = danger; ctx.fillRect(0, 0, width, height);
      const next = latest.current;
      if (next) {
        const me = next.state.snakes.find(s => s.id === next.playerId);
        const oldMe = previous.current?.state.snakes.find(s => s.id === next.playerId);
        const snapshotInterval = previous.current ? next.serverTime - previous.current.serverTime : 100;
        const blend = Math.min(1, (performance.now() - received.current) / Math.max(100, Math.min(1000, snapshotInterval)));
        const camX = oldMe && me ? oldMe.x + (me.x - oldMe.x) * blend : me?.x ?? 0;
        const camY = oldMe && me ? oldMe.y + (me.y - oldMe.y) * blend : me?.y ?? 0;
        const scale = 1 / ONLINE_RULES.viewScale;
        ctx.save(); ctx.translate(width / 2, height / 2); ctx.scale(scale, scale); ctx.translate(-camX, -camY);
        const halfW = width / scale / 2; const halfH = height / scale / 2;
        ctx.save(); ctx.beginPath(); ctx.arc(0, 0, ONLINE_RULES.radius, 0, Math.PI * 2); ctx.clip();
        ctx.fillStyle = background; ctx.fillRect(camX - halfW, camY - halfH, halfW * 2, halfH * 2);
        ctx.fillStyle = grid;
        for (let x = Math.floor((camX - halfW) / 64) * 64; x < camX + halfW; x += 64) {
          for (let y = Math.floor((camY - halfH) / 64) * 64; y < camY + halfH; y += 64) {
            if ((Math.round(x / 64) + Math.round(y / 64)) % 2 === 0) ctx.fillRect(x, y, 64, 64);
          }
        }
        ctx.restore();
        ctx.globalAlpha = .6 + Math.sin(performance.now() / 250) * .25;
        ctx.strokeStyle = boundary; ctx.lineWidth = 10; ctx.beginPath(); ctx.arc(0, 0, ONLINE_RULES.radius, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;
        for (const food of next.state.food) {
          if (Math.abs(food.x - camX) > halfW + 20 || Math.abs(food.y - camY) > halfH + 20) continue;
          const visualFood = { ...food, r: FOOD_RULES[food.kind].radius, color: food.kind === "iceCream" ? "#f9a8d4" : food.kind === "burger" ? "#f59e0b" : "#ef4444" };
          const at = me ? foodMouthPosition(visualFood, me) : food;
          drawArenaFood(ctx, visualFood, at.x, at.y);
        }
        for (const s of next.state.snakes) {
          if (!s.alive) continue;
          const old = previous.current?.state.snakes.find(p => p.id === s.id && p.alive);
          for (let i = s.segments.length - 1; i >= 0; i--) {
            const p = s.segments[i]; const before = old?.segments[i];
            if (!p) continue;
            const x = before ? before[0] + (p[0] - before[0]) * blend : p[0];
            const y = before ? before[1] + (p[1] - before[1]) * blend : p[1];
            if (Math.abs(x - camX) > halfW + 20 || Math.abs(y - camY) > halfH + 20) continue;
            drawSkinSegment(ctx, x, y, 11, s.color, s.id === next.playerId ? glow : s.color, i);
            if (i === 0) {
              ctx.save(); ctx.translate(x, y); ctx.rotate(s.angle);
              ctx.fillStyle = text; ctx.beginPath(); ctx.arc(5, -5, 4, 0, Math.PI * 2); ctx.arc(5, 5, 4, 0, Math.PI * 2); ctx.fill();
              ctx.fillStyle = pupil; ctx.beginPath(); ctx.arc(7, -5, 2, 0, Math.PI * 2); ctx.arc(7, 5, 2, 0, Math.PI * 2); ctx.fill(); ctx.restore();
              if (s.shield > 0) { ctx.strokeStyle = text; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 22, 0, Math.PI * 2); ctx.stroke(); }
              ctx.font = "bold 16px Arial"; ctx.textAlign = "center"; ctx.fillStyle = text; ctx.fillText(s.name + (s.bot ? " [BOT]" : ""), x, y - 28);
            }
          }
        }
        ctx.restore();
      }
      frame = requestAnimationFrame(render);
    };
    frame = requestAnimationFrame(render);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [glow]);

  const setBoosting = (value: boolean) => { input.current.boost = value; setBoost(value); };
  useEffect(() => {
    const down = (e: KeyboardEvent) => { if (e.code === "Space") { e.preventDefault(); input.current.boost = true; setBoost(true); } };
    const up = (e: KeyboardEvent) => { if (e.code === "Space") { input.current.boost = false; setBoost(false); } };
    const blur = () => { input.current.boost = false; setBoost(false); joystick.current = null; setStick({ x: 0, y: 0 }); };
    window.addEventListener("keydown", down); window.addEventListener("keyup", up); window.addEventListener("blur", blur);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", blur); };
  }, []);
  const me = snapshot?.state.snakes.find(s => s.id === snapshot.playerId);
  const board = snapshot ? topOnlinePlayers(snapshot.state.snakes) : [];
  return (
    <section className="online-arena" aria-label="Online arena">
      <canvas ref={canvas} className="online-canvas" aria-label="Shared online game"
        onPointerMove={e => { if (e.pointerType === "mouse") input.current.heading = Math.atan2(e.clientY - e.currentTarget.clientHeight / 2, e.clientX - e.currentTarget.clientWidth / 2); }} />
      <div className="online-toolbar">
        <Button variant="ghost" size="icon" title="Leave online match" aria-label="Leave online match" onClick={onExit}><ArrowLeft /></Button>
        <div><strong>SNAKE ARENA</strong><span role="status">{status}</span></div>
      </div>
      {snapshot && <aside className="online-ranking" aria-label="Top 3 leaderboard">
        <h2>TOP 3 <span>SCORE</span></h2>
        <ol>{board.map((p, i) => <li key={p.id} data-self={p.id === snapshot.playerId}><b>{["①", "②", "③"][i]}</b><span>{p.name}<small>{p.bot ? "BOT" : "PLAYER"}{!p.alive ? " · OUT" : ""}</small></span><strong>{p.score.toLocaleString()}</strong></li>)}</ol>
        <div className="online-ranking-self"><span>YOU</span><strong>{(me?.score ?? 0).toLocaleString()}</strong></div>
      </aside>}
      {me?.alive && <><div className="online-score"><strong>{me.score.toLocaleString()}</strong><span>SCORE · {me.kills} KILLS</span></div>
        <div className="online-joystick" aria-label="Steering joystick"
          onPointerDown={e => { joystick.current = { id: e.pointerId, x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={e => { const j = joystick.current; if (!j || j.id !== e.pointerId) return; const dx = e.clientX - j.x; const dy = e.clientY - j.y; if (Math.hypot(dx, dy) > 4) input.current.heading = Math.atan2(dy, dx); const r = Math.max(1, Math.hypot(dx, dy) / 30); setStick({ x: dx / r, y: dy / r }); }}
          onPointerUp={() => { joystick.current = null; setStick({ x: 0, y: 0 }); }} onPointerCancel={() => { joystick.current = null; setStick({ x: 0, y: 0 }); }}>
          <span style={{ transform: `translate(${stick.x}px, ${stick.y}px)` }} />
        </div>
        <Button variant="ghost" className="online-boost" aria-label="Boost" aria-pressed={boost} title="Boost"
          onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); setBoosting(true); }} onPointerUp={() => setBoosting(false)} onPointerCancel={() => setBoosting(false)}><Zap /></Button>
      </>}
      {(failure || !snapshot || me && !me.alive) && <div className="online-overlay"><div className="online-dialog">
        <h2>{failure ? "CONNECTION INTERRUPTED" : !snapshot ? "JOINING WORLD ARENA" : "GAME OVER"}</h2>
        <p>{failure ? "Your connection to the arena is unavailable." : !snapshot ? "Connecting to the shared arena…" : `SCORE ${me?.score ?? 0} · KILLS ${me?.kills ?? 0}`}</p>
        {failure ? <Button onClick={() => reconnect.current()}><RotateCcw />Reconnect</Button> : snapshot && <Button onClick={() => { action.current = "respawn"; }}><RotateCcw />Play again</Button>}
        <Button variant="ghost" onClick={onExit}><ArrowLeft />Back to menu</Button>
      </div></div>}
    </section>
  );
}