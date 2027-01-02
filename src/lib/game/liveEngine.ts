import { createArenaFood, createRandomFoodSpawner, FOOD_RULES, MAGNET_DURATION_MS, MAGNET_RADIUS, pickupRadius } from "./food";
import { snakeRadius } from "./renderSnake";
import { LIVE_RULES, liveBotCount, liveBotIsSmart, liveBotStartLength, normalizeAngle, turnTowards, type Difficulty, type LiveFood, type LivePose, type LivePower, type LiveSnake, type LiveSnapshot, type Point } from "./liveProtocol";
import { SpatialGrid } from "./spatialGrid";
import { botScale, botTraits } from "./arenaRules";
import { botMind, casualSteer, isSkilledBot, smartSteer } from "./botBrain";
import { botLevel, botName } from "./botNames";
import { isSafeSpawn } from "./spawnSafety";

type Brain = { nextThink: number; heading: number; boost: boolean; difficulty: Difficulty; smart: boolean; skilled: boolean; veryEasy: boolean; startLength: number };
type SpawnPose = Pick<LivePose, "id" | "name" | "bot" | "color" | "glow" | "flag" | "level" | "avatar" | "effect" | "difficulty"> & { startLength?: number; smart?: boolean; skilled?: boolean; veryEasy?: boolean };
type Input = { heading: number; boost: boolean; seq: number; at: number };
const BOT_TUNING = {
  EASY: { reaction: .55, sight: 350, turn: 2.5, error: .28, aggression: .05 },
  NORMAL: { reaction: .32, sight: 520, turn: 3.5, error: .14, aggression: .22 },
  HARD: { reaction: .2, sight: 700, turn: 4.8, error: .08, aggression: .38 },
} as const;
function tuningFor(brain: Brain) {
  if (brain.veryEasy) return { reaction: .95, sight: 180, turn: 1.2, error: .8, aggression: 0 };
  const tuning = BOT_TUNING[brain.difficulty];
  if (!brain.smart) return tuning;
  return { reaction: tuning.reaction * .84, sight: tuning.sight * 1.12, turn: tuning.turn * 1.05,
    error: tuning.error * .9, aggression: Math.min(.65, tuning.aggression + .06) };
}
const BOT_COLORS = ["#22d3ee", "#fbbf24", "#f472b6", "#a3e635", "#fb7185", "#c084fc", "#38bdf8", "#fb923c", "#34d399", "#e879f9"];
const distanceSquared = (a: Point, b: Point) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
export function segmentDistanceSquared(p: Point, a: Point, b: Point) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const ratio = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return distanceSquared(p, [a[0] + ratio * dx, a[1] + ratio * dy]);
}
export class LiveWorld {
  snakes = new Map<string, LiveSnake>();
  food = new Map<string, LiveFood>();
  powers: LivePower[] = [];
  inputs = new Map<string, Input>();
  brains = new Map<string, Brain>();
  tick = 0;
  time = 0;
  eaten = new Set<string>();
  added = new Map<string, LiveFood>();
  private readonly foodGrid = new SpatialGrid<LiveFood>();
  private readonly bodyGrid = new SpatialGrid<{ id: string; index: number }>();
  private readonly movedGrid = new SpatialGrid<{ id: string; index: number }>();
  trails = new Map<string, Point[]>();
  keyframe = true;
  deaths: { id: string; score: number; kills: number; length: number; generation: number }[] = [];
  private serial = 0;
  private readonly nextFood: ReturnType<typeof createRandomFoodSpawner>;
  constructor(public roomId: string, private random = Math.random) {
    this.nextFood = createRandomFoodSpawner(() => { const p = this.point(); return { x: p[0], y: p[1] }; }, this.random);
    for (let i = 0; i < LIVE_RULES.foodCount; i++) this.spawnFood();
    for (let i = 0; i < 12; i++) this.powers.push({ ...this.newPower(), kind: i % 3 === 0 ? "magnet" : i % 3 === 1 ? "speed" : "shield" });
  }
  private point(radius = LIVE_RULES.radius - 250): Point {
    const a = this.random() * Math.PI * 2, r = Math.sqrt(this.random()) * radius;
    return [Math.cos(a) * r, Math.sin(a) * r];
  }
  private spawnFood(point?: Point, roll = this.random()) {
    const f = point ? createArenaFood({ x: point[0], y: point[1] }, roll) : this.nextFood();
    if (f.kind === "mass") return;
    const food = { id: `f${++this.serial}`, x: f.x, y: f.y, kind: f.kind, value: f.value };
    this.food.set(food.id, food); this.added.set(food.id, food);
  }
  private newPower(): LivePower {
    const p = this.point();
    return { id: `p${++this.serial}`, x: p[0], y: p[1], kind: (["speed", "magnet", "shield"] as const)[Math.floor(this.random() * 3)] };
  }
  spawn(pose: SpawnPose) {
    const { startLength: requestedStartLength, smart, skilled, veryEasy, ...livePose } = pose;
    const candidateLength = Number.isFinite(requestedStartLength) ? requestedStartLength ?? LIVE_RULES.startLength : LIVE_RULES.startLength;
    const startLength = pose.bot ? Math.round(Math.max(LIVE_RULES.startLength, Math.min(LIVE_RULES.maxLength, candidateLength))) : LIVE_RULES.startLength;
    let point: Point = [0, 0]; let safest = -1;
    for (let attempt = 0; attempt < 200; attempt++) {
      const candidate = this.point(LIVE_RULES.radius - Math.max(600, startLength * LIVE_RULES.segmentSpacing + 40));
      let clearance = Infinity;
      for (const s of this.snakes.values()) if (s.alive) for (const p of s.segments) clearance = Math.min(clearance, distanceSquared(candidate, p));
      if (pose.bot) {
        // Bots never appear near, or in the path of, a real player.
        const heading = Math.atan2(-candidate[1], -candidate[0]);
        const body = Array.from({ length: Math.ceil(startLength / 10) + 1 }, (_, i) => ({
          x: candidate[0] - Math.cos(heading) * i * 10 * LIVE_RULES.segmentSpacing,
          y: candidate[1] - Math.sin(heading) * i * 10 * LIVE_RULES.segmentSpacing,
        }));
        const players = [...this.snakes.values()].filter((s) => s.alive && !s.bot)
          .map((s) => ({ angle: s.angle, segments: s.segments.map(([x, y]) => ({ x, y })) }));
        if (!isSafeSpawn(body, players)) { if (safest < 0) point = candidate; continue; }
      }
      if (clearance > safest) { point = candidate; safest = clearance; }
      if (clearance > (pose.bot ? 500 : 250) ** 2) break;
    }
    const angle = Math.atan2(-point[1], -point[0]);
    const old = this.snakes.get(pose.id);
    const snake: LiveSnake = { ...livePose, connected: true, alive: true, x: point[0], y: point[1], angle,
      boosting: false, score: 0, kills: 0, length: startLength, shield: LIVE_RULES.shieldSeconds,
      powers: { speed: 0, magnet: 0, shield: 0 }, generation: (old?.generation ?? 0) + 1, ack: 0,
      segments: Array.from({ length: startLength }, (_, i) => [point[0] - Math.cos(angle) * i * LIVE_RULES.segmentSpacing, point[1] - Math.sin(angle) * i * LIVE_RULES.segmentSpacing]),
    };
    this.snakes.set(snake.id, snake);
    this.inputs.set(snake.id, { heading: angle, boost: false, seq: 0, at: this.time });
    this.trails.set(snake.id, []); this.keyframe = true;
    if (snake.bot) this.brains.set(snake.id, { nextThink: 0, heading: angle, boost: false, difficulty: snake.difficulty ?? "NORMAL", smart: smart ?? false, skilled: skilled ?? false, veryEasy: veryEasy ?? false, startLength });
    return snake;
  }
  remove(id: string) { this.snakes.delete(id); this.inputs.delete(id); this.brains.delete(id); this.trails.delete(id); this.keyframe = true; }
  fillBots() {
    const humans = [...this.snakes.values()].filter(s => !s.bot).length;
    const wanted = liveBotCount(humans), bots = [...this.snakes.values()].filter(s => s.bot);
    for (const bot of bots.slice(wanted)) this.remove(bot.id);
    const taken = new Set([...this.snakes.values()].map((s) => s.name));
    for (let i = bots.length; i < wanted; i++) {
      const veryEasy = botTraits(i).veryEasy && !isSkilledBot(i);
      const difficulty: Difficulty = veryEasy ? "EASY" : i % 5 === 0 ? "HARD" : i % 3 === 0 ? "NORMAL" : "EASY";
      this.spawn({ id: `bot-${++this.serial}`, name: botName(taken, () => this.random()), level: botLevel(() => this.random()), bot: true, difficulty,
        color: BOT_COLORS[i % BOT_COLORS.length], glow: BOT_COLORS[i % BOT_COLORS.length], avatar: "", effect: "none",
        smart: liveBotIsSmart(i), skilled: isSkilledBot(i), veryEasy, startLength: liveBotStartLength(i) });
    }
  }
  setInput(id: string, heading: number, boost: boolean, seq: number) {
    const s = this.snakes.get(id), old = this.inputs.get(id);
    if (!s || s.bot || !Number.isFinite(heading) || !Number.isSafeInteger(seq) || seq <= (old?.seq ?? -1)) return false;
    this.inputs.set(id, { heading: normalizeAngle(heading), boost, seq, at: this.time }); return true;
  }
  private think(s: LiveSnake, brain: Brain, foodGrid: SpatialGrid<LiveFood>, bodyGrid: SpatialGrid<{ id: string; index: number }>) {
    if (this.time < brain.nextThink) return;
    const tuning = tuningFor(brain), p: Point = [s.x, s.y];
    brain.nextThink = this.time + tuning.reaction * (.8 + this.random() * .4);
    let vx = Math.cos(s.angle), vy = Math.sin(s.angle), strategy = "forage";
    let best = Infinity;
    for (const candidate of foodGrid.nearby(p[0], p[1], tuning.sight)) {
      const cost = distanceSquared(p, [candidate.x, candidate.y]) / Math.sqrt(candidate.value.value);
      if (cost < best) { best = cost; vx = candidate.x - s.x; vy = candidate.y - s.y; }
    }
    const magnitude = Math.hypot(vx, vy) || 1; vx /= magnitude; vy /= magnitude;
    if (brain.skilled) {
      const choice = smartSteer({
        x: s.x, y: s.y, angle: s.angle, length: s.length, centre: { x: 0, y: 0 }, radius: LIVE_RULES.radius,
        food: foodGrid.nearby(s.x, s.y, 900).map((hit) => hit.value),
        bodies: bodyGrid.nearby(s.x, s.y, 380).filter((hit) => hit.value.id !== s.id),
        prey: [...this.snakes.values()].filter((o) => o.alive && o.id !== s.id && o.shield <= 0),
      });
      brain.heading = choice.angle;
      brain.boost = choice.boost;
      brain.nextThink = Math.min(brain.nextThink, this.time + 0.1);
      return;
    }
    if (!brain.skilled) {
      const mind = botMind(s.id, this.time * 1000);
      // Alert spells need quick reactions; otherwise the slow default timing applies.
      if (mind.attentive || mind.bold) brain.nextThink = Math.min(brain.nextThink, this.time + 0.25);
      const human = [...this.snakes.values()].find((o) => !o.bot && o.alive && o.shield <= 0 && Math.hypot(o.x - s.x, o.y - s.y) < 420);
      const heading = casualSteer(s, bodyGrid.nearby(s.x, s.y, 170).filter((hit) => hit.value.id !== s.id), human ?? null, mind);
      if (heading !== null) { brain.heading = heading; brain.boost = false; return; }
    }
    if (brain.veryEasy) {
      if (best === Infinity) { vx = Math.cos(s.angle + (this.random() - .5) * 1.5); vy = Math.sin(s.angle + (this.random() - .5) * 1.5); }
      if (Math.hypot(s.x, s.y) > LIVE_RULES.radius - 80) { vx = -s.x; vy = -s.y; }
      brain.heading = Math.atan2(vy, vx) + (this.random() - .5) * tuning.error;
      brain.boost = false;
      return;
    }
    if (Math.hypot(s.x, s.y) > LIVE_RULES.radius - 350) { vx = -s.x; vy = -s.y; strategy = "escape"; }
    else {
      let dangerX = 0, dangerY = 0;
      const ahead: Point = [s.x + Math.cos(s.angle) * 85, s.y + Math.sin(s.angle) * 85];
      for (const item of bodyGrid.nearby(ahead[0], ahead[1], 160)) {
        if (item.value.id === s.id) continue;
        const distance = Math.max(18, Math.sqrt(distanceSquared(ahead, [item.x, item.y])));
        dangerX += (ahead[0] - item.x) / distance ** 2; dangerY += (ahead[1] - item.y) / distance ** 2;
      }
      if (Math.hypot(dangerX, dangerY) > .02) { vx = dangerX; vy = dangerY; strategy = "escape"; }
      else if (s.length > LIVE_RULES.startLength + 20 && this.random() < tuning.aggression) {
        for (const target of this.snakes.values()) {
          if (target.id === s.id || !target.alive || target.shield > 0 || target.length * 1.25 >= s.length) continue;
          const distance = Math.hypot(target.x - s.x, target.y - s.y);
          if (distance < tuning.sight && distance > 160) {
            const aheadTime = Math.min(.7, distance / LIVE_RULES.boostSpeed);
            vx = target.x + Math.cos(target.angle) * LIVE_RULES.speed * aheadTime - s.x;
            vy = target.y + Math.sin(target.angle) * LIVE_RULES.speed * aheadTime - s.y;
            strategy = "intercept"; break;
          }
        }
      }
    }
    brain.heading = Math.atan2(vy, vx) + (this.random() - .5) * tuning.error;
    brain.boost = s.length > LIVE_RULES.startLength + 10 && strategy !== "forage" && Math.abs(normalizeAngle(brain.heading - s.angle)) < .45 && Math.hypot(s.x, s.y) < LIVE_RULES.radius - 450;
  }
  step(dt = LIVE_RULES.tickMs / 1000) {
    this.tick++; this.time += dt;
    const foodGrid = this.foodGrid, bodyGrid = this.bodyGrid;
    foodGrid.clear(); bodyGrid.clear();
    for (const f of this.food.values()) foodGrid.add(f.x, f.y, f);
    for (const s of this.snakes.values()) if (s.alive) s.segments.forEach((p, index) => bodyGrid.add(p[0], p[1], { id: s.id, index }));
    const starts = new Map<string, Point>();
    for (const s of this.snakes.values()) {
      if (!s.alive) {
        const brain = this.brains.get(s.id);
        if (s.bot && brain && this.time > brain.nextThink) this.spawn({ id: s.id, name: s.name, bot: true,
          difficulty: brain.difficulty, color: s.color, glow: s.glow, flag: s.flag, level: s.level, avatar: s.avatar, effect: s.effect,
          smart: brain.smart, skilled: brain.skilled, veryEasy: brain.veryEasy, startLength: brain.startLength });
        continue;
      }
      starts.set(s.id, [s.x, s.y]);
      s.shield = Math.max(0, s.shield - dt);
      for (const key of ["speed", "magnet", "shield"] as const) s.powers[key] = Math.max(0, s.powers[key] - dt);
      const brain = this.brains.get(s.id);
      if (brain) this.think(s, brain, foodGrid, bodyGrid);
      const command = this.inputs.get(s.id);
      const target = brain?.heading ?? command?.heading ?? s.angle;
      const wantsBoost = brain?.boost ?? (command?.boost && this.time - command.at < 1 && s.connected);
      s.boosting = Boolean(wantsBoost && s.length > LIVE_RULES.startLength);
      s.angle = turnTowards(s.angle, target, dt, brain ? tuningFor(brain).turn : LIVE_RULES.turnRate);
      const speed = (s.boosting ? LIVE_RULES.boostSpeed : LIVE_RULES.speed) * (s.powers.speed ? 1.35 : 1);
      s.x += Math.cos(s.angle) * speed * dt; s.y += Math.sin(s.angle) * speed * dt;
      const head: Point = [s.x, s.y]; s.segments.unshift(head);
      if (s.boosting && this.tick % 10 === 0) s.length = Math.max(LIVE_RULES.startLength, s.length - 1);
      s.segments.length = Math.min(s.segments.length, Math.floor(s.length));
      this.trails.get(s.id)?.push(head); s.ack = command?.seq ?? 0;
      const headRadius = snakeRadius(Math.max(0, s.length - 150));
      const eatRadius = s.powers.magnet > 0 ? MAGNET_RADIUS : pickupRadius(headRadius * (s.bot ? botScale(s.length) : 1), 11);
      for (const item of foodGrid.nearby(head[0], head[1], eatRadius)) {
        const range = s.powers.magnet > 0 ? MAGNET_RADIUS : pickupRadius(headRadius * (s.bot ? botScale(s.length) : 1), FOOD_RULES[item.value.kind].radius);
        if (distanceSquared(head, [item.x, item.y]) > range ** 2) continue;
        if (!this.food.delete(item.value.id)) continue;
        this.eaten.add(item.value.id); this.added.delete(item.value.id);
        s.score += item.value.value; s.length = Math.min(LIVE_RULES.maxLength, s.length + item.value.value);
        this.spawnFood();
      }
      this.powers = this.powers.map(power => {
        if (distanceSquared(head, [power.x, power.y]) > 24 ** 2) return power;
        s.powers[power.kind] = power.kind === "magnet" ? MAGNET_DURATION_MS / 1000 : 8; return this.newPower();
      });
    }
    // Swept head tests prevent boost from tunnelling through a body between ticks.
    const movedGrid = this.movedGrid;
    movedGrid.clear();
    for (const s of this.snakes.values()) if (s.alive) s.segments.forEach((p, index) => movedGrid.add(p[0], p[1], { id: s.id, index }));
    const deaths = new Map<string, string | null>();
    for (const s of this.snakes.values()) {
      if (!s.alive) continue;
      if (Math.hypot(s.x, s.y) > LIVE_RULES.radius) { deaths.set(s.id, null); continue; }
      if (s.shield > 0) continue;
      const head: Point = [s.x, s.y], start = starts.get(s.id) ?? head;
      for (const item of movedGrid.nearby(head[0], head[1], 40)) {
        const other = this.snakes.get(item.value.id);
        if (!other || other.id === s.id || item.value.index < 4 || other.shield > 0) continue;
        if (segmentDistanceSquared([item.x, item.y], start, head) < (other.bot ? 19 * (1 + (botScale(other.length) - 1) / 2) : 19) ** 2) { deaths.set(s.id, other.id); break; }
      }
      if (deaths.has(s.id) && s.powers.shield > 0) { deaths.delete(s.id); s.powers.shield = 0; s.shield = 1; }
    }
    for (const [id, killerId] of deaths) {
      const s = this.snakes.get(id); if (!s || !s.alive) continue;
      s.alive = false; s.boosting = false;
      const killer = killerId ? this.snakes.get(killerId) : undefined; if (killer) killer.kills++;
      this.deaths.push({ id, score: s.score, kills: s.kills, length: s.length, generation: s.generation });
      const brain = this.brains.get(id); if (brain) brain.nextThink = this.time + 2;
      for (let i = 0; i < s.segments.length; i += 5) this.spawnFood(s.segments[i], .8);
    }
    // Death food is bounded, so long-running matches cannot grow without limit.
    while (this.food.size > LIVE_RULES.foodCount + 300) {
      const oldest = this.food.keys().next().value; if (!oldest) break;
      this.food.delete(oldest); this.added.delete(oldest); this.eaten.add(oldest);
    }
  }
  snapshot(serverTime = Date.now()): LiveSnapshot {
    return { roomId: this.roomId, tick: this.tick, serverTime, snakes: [...this.snakes.values()].map(s => ({ ...s, powers: { ...s.powers }, segments: s.segments.map(p => [...p] as Point) })), food: [...this.food.values()], powers: this.powers };
  }
  clearNetworkChanges() { this.eaten.clear(); this.added.clear(); for (const trail of this.trails.values()) trail.length = 0; this.keyframe = false; }
}