import CustomRoom from "@/components/CustomRoom";
import LiveArena from "@/components/LiveArena";
import { CosmeticPreview } from "@/components/CosmeticPreview";
import { Button } from "@/components/ui/button";
import { liveServerUrl, shouldStartPractice, wakeLiveServer } from "@/lib/game/liveConnection";
import { drawSnakeModel } from "@/lib/game/renderSnake";
import { createArenaFx } from "@/lib/game/arenaFx";
import { foodAhead } from "@/lib/game/eating";
import { botMind, casualSteer, isSkilledBot, smartSteer } from "@/lib/game/botBrain";
import { hasAds, initOwnAds, showInterstitial, showReward } from "@/lib/ads";
import { isPortalBuild, setPlaying } from "@/lib/platform";
import { FirstMatchHint } from "@/components/FirstMatchHint";
import { botLevel, botName } from "@/lib/game/botNames";
import { isSafeSpawn } from "@/lib/game/spawnSafety";
import { SkeletonRows } from "@/components/Skeleton";
import { withTimeout } from "@/lib/resilience";
import { MiniBoard, topRows, type BoardRow } from "@/components/MiniBoard";
import { levelInfo } from "@/lib/levels";
import { addLocalXp, matchXp, setServerXp } from "@/lib/levels";
import { LevelBar, LevelUp, usePlayerLevel } from "@/components/PlayerLevel";
import { BoostButton, HudStats } from "@/components/ArenaHud";
import { drawParticles, emitEffect as emitParticles, type Particle } from "@/lib/game/effects";
import { drawAvatarCharm } from "@/lib/game/avatarCharm";
import { SpatialGrid } from "@/lib/game/spatialGrid";
import { createTouchStick } from "@/lib/game/touchStick";
import { createRenderQuality } from "@/lib/game/renderQuality";
import { advanceFixedSteps, SIMULATION_STEP_MS } from "@/lib/game/fixedStep";
import { ARENA_SCALE, botScale, botTraits, largerArenaSize, type BotTraits } from "@/lib/game/arenaRules";
import portraitArena from "@/assets/portrait-arena-bg.jpg";
import portraitLogo from "@/assets/snake-arena-portrait-logo.png";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { Settings, Coins } from "lucide-react";
import { playSfx as playLibSfx, duckFor, type SfxKind } from "@/lib/sfx";
import { getRankedLeaderboard, getRankedProfile, submitRankedResult, syncRankedCoins } from "@/lib/ranked.functions";
import { createRandomFoodSpawner, drawArenaFood, pickupRadius, foodEatingSound, MAGNET_DURATION_MS, MAGNET_RADIUS, type ArenaFood } from "@/lib/game/food";
import {
  COINS_PER_KILL,
  COIN_EVENT,
  RARITY,
  PENDING_KEY,
  addCoins,
  addPending,
  adjustCoins,
  itemKey,
  matchPayout,
  matchReward,
  priceFor,
  rarityFor,
  readCoins,
  readOwned,
  readPending,
  writeOwned,
  writeServerCoins,
} from "@/lib/economy";


export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "SnakeArena — Snake Battle Game" },
      {
        name: "description",
        content:
          "Grow your snake, collect food, and outplay rivals in a fast circular arena. Custom private rooms, flag skins, avatars, effects and a coin shop.",
      },
      { property: "og:title", content: "SnakeArena — Snake Battle Game" },
      {
        property: "og:description",
        content:
          "Grow, boost and battle in a circular arena. Private custom rooms, flag skins, avatars, crazy effects and a coin shop.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://endless-worm-game.lovable.app/" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "https://endless-worm-game.lovable.app/" }],
  }),

  component: Game,
});

type Vec = { x: number; y: number };
type PowerType = "speed" | "magnet" | "shield";
type Snake = {
  level: number;
  skilled: boolean;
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
  ai?: { changeIn: number; boostCd: number; traits: BotTraits };
  powers: Partial<Record<PowerType, number>>; // ms remaining
  flag?: string;
  name?: string;
  avatar?: string;
};
type Food = ArenaFood;
type PowerUp = { x: number; y: number; type: PowerType };
type Obstacle = { x: number; y: number; r: number };

// +50% pro: faster base speed and sharper turn radius across the board
const BASE_SPEED = 3.0;
const BOOST_SPEED = 5.6;
const TURN_RATE = 0.12;
const SEG_SPACING = 6;
const START_LEN = 30;
const POWER_DURATION = 8000;
const GAME_VIEW_SCALE = 1.82;
const FOOD_DENSITY_MULTIPLIER = 2;
const BOT_COUNT_MULTIPLIER = 3.75; // doubled: Offline has no real players
const START_SNAKE_SIZE = 11;
const BOT_THINK_INTERVAL = 4;
const BOT_SKILL_MULTIPLIER = 0.7;

function rand(a: number, b: number) {
  return a + Math.random() * (b - a);
}
const COLORS: [string, string][] = [
  ["#22d3ee", "#0ea5b7"],
  ["#f472b6", "#db2777"],
  ["#facc15", "#ca8a04"],
  ["#a78bfa", "#7c3aed"],
  ["#34d399", "#059669"],
  ["#fb7185", "#e11d48"],
  ["#60a5fa", "#2563eb"],
];

type Skin = { id: string; name: string; flag: string; colors: [string, string] };
// Colors taken from each country's actual flag palette.
const SKINS: Skin[] = [
  { id: "cyan", name: "Cyan", flag: "🐍", colors: ["#22d3ee", "#0ea5b7"] },
  { id: "usa", name: "USA", flag: "🇺🇸", colors: ["#b31942", "#0a3161"] },
  { id: "jp", name: "Japan", flag: "🇯🇵", colors: ["#ffffff", "#bc002d"] },
  { id: "br", name: "Brazil", flag: "🇧🇷", colors: ["#009c3b", "#ffdf00"] },
  { id: "fr", name: "France", flag: "🇫🇷", colors: ["#0055a4", "#ef4135"] },
  { id: "in", name: "India", flag: "🇮🇳", colors: ["#ff9933", "#138808"] },
  { id: "it", name: "Italy", flag: "🇮🇹", colors: ["#008c45", "#cd212a"] },
  { id: "de", name: "Germany", flag: "🇩🇪", colors: ["#000000", "#ffce00"] },
  { id: "mx", name: "Mexico", flag: "🇲🇽", colors: ["#006341", "#c8102e"] },
  { id: "pt", name: "Portugal", flag: "🇵🇹", colors: ["#046a38", "#da291c"] },
  { id: "kr", name: "Korea", flag: "🇰🇷", colors: ["#cd2e3a", "#0047a0"] },
  { id: "za", name: "S. Africa", flag: "🇿🇦", colors: ["#007a4d", "#ffb612"] },
  { id: "ar", name: "Argentina", flag: "🇦🇷", colors: ["#74acdf", "#f6b40e"] },
  { id: "gb", name: "UK", flag: "🇬🇧", colors: ["#012169", "#c8102e"] },
  { id: "es", name: "Spain", flag: "🇪🇸", colors: ["#aa151b", "#f1bf00"] },
  { id: "se", name: "Sweden", flag: "🇸🇪", colors: ["#006aa7", "#fecc00"] },
  { id: "ng", name: "Nigeria", flag: "🇳🇬", colors: ["#008751", "#ffffff"] },
  { id: "tr", name: "Türkiye", flag: "🇹🇷", colors: ["#e30a17", "#ffffff"] },
  { id: "au", name: "Australia", flag: "🇦🇺", colors: ["#00008b", "#ff0000"] },
  { id: "ca", name: "Canada", flag: "🇨🇦", colors: ["#d80621", "#ffffff"] },
  { id: "cn", name: "China", flag: "🇨🇳", colors: ["#ee1c25", "#ffff00"] },
  { id: "jm", name: "Jamaica", flag: "🇯🇲", colors: ["#009b3a", "#fed100"] },
];


// Floating head-tethered avatar charms. Includes skulls & popular faces.
const AVATARS: { id: string; emoji: string; label: string }[] = [
  { id: "none", emoji: "", label: "None" },
  { id: "skull", emoji: "💀", label: "Skull" },
  { id: "skull-bones", emoji: "☠️", label: "Skull & Bones" },
  { id: "ghost", emoji: "👻", label: "Ghost" },
  { id: "devil", emoji: "😈", label: "Devil" },
  { id: "demon", emoji: "👹", label: "Demon" },
  { id: "ogre", emoji: "👺", label: "Ogre" },
  { id: "alien", emoji: "👽", label: "Alien" },
  { id: "robot", emoji: "🤖", label: "Robot" },
  { id: "clown", emoji: "🤡", label: "Clown" },
  { id: "poop", emoji: "💩", label: "Poop" },
  { id: "fire", emoji: "🔥", label: "Fire" },
  { id: "star", emoji: "⭐", label: "Star" },
  { id: "crown", emoji: "👑", label: "Crown" },
  { id: "heart", emoji: "❤️", label: "Heart" },
  { id: "cool", emoji: "😎", label: "Cool" },
  { id: "smile", emoji: "😀", label: "Smile" },
  { id: "laugh", emoji: "😂", label: "Laugh" },
  { id: "wink", emoji: "😉", label: "Wink" },
  { id: "love", emoji: "😍", label: "Love" },
  { id: "tongue", emoji: "😜", label: "Tongue" },
  { id: "angry", emoji: "😡", label: "Angry" },
  { id: "cry", emoji: "😭", label: "Cry" },
  { id: "sleep", emoji: "😴", label: "Sleep" },
  { id: "money", emoji: "🤑", label: "Money" },
  { id: "nerd", emoji: "🤓", label: "Nerd" },
  { id: "mask", emoji: "😷", label: "Mask" },
  { id: "vomit", emoji: "🤮", label: "Sick" },
  { id: "explode", emoji: "🤯", label: "Mind Blown" },
  { id: "ninja", emoji: "🥷", label: "Ninja" },
  { id: "zombie", emoji: "🧟", label: "Zombie" },
  { id: "vampire", emoji: "🧛", label: "Vampire" },
  { id: "wizard", emoji: "🧙", label: "Wizard" },
  { id: "dragon", emoji: "🐲", label: "Dragon" },
  { id: "lion", emoji: "🦁", label: "Lion" },
  { id: "tiger", emoji: "🐯", label: "Tiger" },
  { id: "unicorn", emoji: "🦄", label: "Unicorn" },
  { id: "pumpkin", emoji: "🎃", label: "Pumpkin" },
  { id: "goblin", emoji: "👾", label: "Goblin" },
  { id: "imp", emoji: "👿", label: "Imp" },
  { id: "cyclops", emoji: "👁️", label: "Cyclops" },
  { id: "brain", emoji: "🧠", label: "Brain" },
  { id: "eyes", emoji: "👀", label: "Eyes" },
  { id: "tongue2", emoji: "👅", label: "Lick" },
  { id: "kiss", emoji: "😘", label: "Kiss" },
  { id: "smirk", emoji: "😏", label: "Smirk" },
  { id: "evil", emoji: "🥸", label: "Disguise" },
  { id: "cowboy", emoji: "🤠", label: "Cowboy" },
  { id: "party", emoji: "🥳", label: "Party" },
  { id: "hot", emoji: "🥵", label: "Melting" },
  { id: "cold", emoji: "🥶", label: "Frozen" },
  { id: "star2", emoji: "🤩", label: "Star Eyes" },
  { id: "monocle", emoji: "🧐", label: "Monocle" },
  { id: "angel", emoji: "😇", label: "Angel" },
  { id: "shark", emoji: "🦈", label: "Shark" },
  { id: "wolf", emoji: "🐺", label: "Wolf" },
  { id: "bear", emoji: "🐻", label: "Bear" },
  { id: "panda", emoji: "🐼", label: "Panda" },
  { id: "fox", emoji: "🦊", label: "Fox" },
  { id: "cat", emoji: "🐱", label: "Cat" },
  { id: "octopus", emoji: "🐙", label: "Octopus" },
  { id: "snake2", emoji: "🐍", label: "Snake" },
  { id: "tRex", emoji: "🦖", label: "T-Rex" },
  { id: "spider", emoji: "🕷️", label: "Spider" },
  { id: "scorpion", emoji: "🦂", label: "Scorpion" },
  { id: "bomb", emoji: "💣", label: "Bomb" },
  { id: "boom", emoji: "💥", label: "Boom" },
  { id: "lightning", emoji: "⚡", label: "Lightning" },
  { id: "diamond", emoji: "💎", label: "Diamond" },
  { id: "eye-magic", emoji: "🧿", label: "Evil Eye" },
];

type Theme = { id: string; name: string; colors: [string, string] };
const THEMES: Theme[] = [
  { id: "skin", name: "Skin Default", colors: ["#22d3ee", "#0ea5b7"] },
  { id: "db-red", name: "Dark Blue / Red", colors: ["#1e3a8a", "#dc2626"] },
  { id: "navy-crimson", name: "Navy / Crimson", colors: ["#0f172a", "#991b1b"] },
  { id: "midnight-scarlet", name: "Midnight / Scarlet", colors: ["#172554", "#c2410c"] },
  { id: "steel-blood", name: "Steel / Blood", colors: ["#1e40af", "#7f1d1d"] },
  { id: "slate-ruby", name: "Slate / Ruby", colors: ["#334155", "#9f1239"] },
  { id: "royal-wine", name: "Royal / Wine", colors: ["#312e81", "#881337"] },
  { id: "denim-cherry", name: "Denim / Cherry", colors: ["#1d4ed8", "#be123c"] },
  // CRAZY high-graphics themes
  { id: "neon-cyber", name: "⚡ Neon Cyber", colors: ["#22d3ee", "#f472b6"] },
  { id: "toxic", name: "☢️ Toxic Waste", colors: ["#84cc16", "#22c55e"] },
  { id: "lava", name: "🌋 Lava Flow", colors: ["#f97316", "#dc2626"] },
  { id: "galaxy", name: "🌌 Galaxy", colors: ["#7c3aed", "#0ea5e9"] },
  { id: "aurora", name: "🌠 Aurora", colors: ["#10b981", "#8b5cf6"] },
  { id: "sunset", name: "🌇 Sunset", colors: ["#f59e0b", "#ec4899"] },
  { id: "ice", name: "❄️ Ice Storm", colors: ["#67e8f9", "#818cf8"] },
  { id: "gold", name: "🏆 Pure Gold", colors: ["#fde047", "#eab308"] },
  { id: "hellfire", name: "🔥 Hellfire", colors: ["#dc2626", "#111827"] },
  { id: "voidcore", name: "🕳️ Void Core", colors: ["#4c1d95", "#000000"] },
  { id: "candy", name: "🍭 Candy Rush", colors: ["#f472b6", "#22d3ee"] },
  { id: "ghost", name: "👻 Phantom", colors: ["#e5e7eb", "#6b7280"] },
];

// EFFECTS — visual trails/auras rendered around the snake
type EffectId = "none" | "fire" | "electric" | "rainbow" | "toxic" | "frost" | "shadow" | "cosmic" | "sparkle" | "bloodmoon";
const EFFECTS: { id: EffectId; label: string; icon: string }[] = [
  { id: "none", label: "None", icon: "🚫" },
  { id: "fire", label: "Inferno", icon: "🔥" },
  { id: "electric", label: "Electric", icon: "⚡" },
  { id: "rainbow", label: "Rainbow", icon: "🌈" },
  { id: "toxic", label: "Toxic", icon: "☢️" },
  { id: "frost", label: "Frostbite", icon: "❄️" },
  { id: "shadow", label: "Shadow", icon: "🕳️" },
  { id: "cosmic", label: "Cosmic", icon: "🌌" },
  { id: "sparkle", label: "Sparkle", icon: "✨" },
  { id: "bloodmoon", label: "Blood Moon", icon: "🩸" },
];

// Effect particle



function resolveColors(themeId: string, skinId?: string): [string, string] {
  const t = THEMES.find((x) => x.id === themeId);
  if (t && t.id !== "skin") return t.colors;
  if (skinId) {
    const s = SKINS.find((x) => x.id === skinId);
    if (s) return s.colors;
  }
  return COLORS[Math.floor(Math.random() * COLORS.length)];
}
function pickRandomColors(): [string, string] {
  const roll = Math.random();
  if (roll < 0.45) {
    const t = THEMES[1 + Math.floor(Math.random() * (THEMES.length - 1))];
    return t.colors;
  }
  return COLORS[Math.floor(Math.random() * COLORS.length)];
}


type MapDef = {
  id: string;
  name: string;
  size: number;
  obstacles: (size: number) => Obstacle[];
};
const MAPS: MapDef[] = [
  { id: "open", name: "Open Field", size: 10000, obstacles: () => [] },
  {
    id: "small",
    name: "Small Arena",
    size: 4500,
    obstacles: () => [],
  },
  {
    id: "asteroids",
    name: "Asteroids",
    size: 10000,
    obstacles: (size) => {
      const arr: Obstacle[] = [];
      for (let i = 0; i < 70; i++) {
        arr.push({ x: rand(300, size - 300), y: rand(300, size - 300), r: rand(40, 90) });
      }
      return arr;
    },
  },
  {
    id: "cross",
    name: "Cross Maze",
    size: 10000,
    obstacles: (size) => {
      const arr: Obstacle[] = [];
      const c = size / 2;
      for (let i = -22; i <= 22; i++) {
        arr.push({ x: c + i * 55, y: c, r: 28 });
        arr.push({ x: c, y: c + i * 55, r: 28 });
      }
      return arr;
    },
  },
];

function makeSnake(mapSize: number, isPlayer: boolean, colors?: [string, string], flag?: string, botIndex = -1): Snake {
  const [c, g] = colors ?? COLORS[Math.floor(Math.random() * COLORS.length)];
  const x = rand(400, mapSize - 400);
  const y = rand(400, mapSize - 400);
  const segs: Vec[] = [];
  const traits = botTraits(botIndex);
  const startLength = isPlayer ? START_LEN : traits.startLength;
  for (let i = 0; i < startLength; i++) segs.push({ x: x - i * SEG_SPACING, y });
  return {
    segments: segs,
    angle: 0,
    targetAngle: 0,
    speed: BASE_SPEED,
    color: c,
    glow: g,
    size: START_SNAKE_SIZE + (startLength - START_LEN) / 48,
    length: startLength,
    boosting: false,
    alive: true,
    isPlayer,
    ai: isPlayer ? undefined : { changeIn: 0, boostCd: 0, traits },
    powers: {},
    flag: isPlayer ? flag : "",
    level: 0,
    skilled: false,
  };
}

type Stats = { best: number; longest: number; games: number; mostKills: number };
function loadStats(): Stats {
  if (typeof window === "undefined") return { best: 0, longest: 0, games: 0, mostKills: 0 };
  try {
    return {
      best: Number(localStorage.getItem("slitherBest") || 0),
      longest: Number(localStorage.getItem("slitherLongest") || 0),
      games: Number(localStorage.getItem("slitherGames") || 0),
      mostKills: Number(localStorage.getItem("slitherMostKills") || 0),
    };
  } catch {
    return { best: 0, longest: 0, games: 0, mostKills: 0 };
  }
}

function getRankedPlayerKey() {
  if (typeof window === "undefined") return "";
  const stored = localStorage.getItem("snakeArenaPlayerKey");
  if (stored) return stored;
  const key = `${crypto.randomUUID()}-${crypto.randomUUID()}`;
  localStorage.setItem("snakeArenaPlayerKey", key);
  return key;
}


const POWER_COLORS: Record<PowerType, string> = {
  speed: "#fbbf24",
  magnet: "#a855f7",
  shield: "#38bdf8",
};
const POWER_LABEL: Record<PowerType, string> = {
  speed: "⚡",
  magnet: "🧲",
  shield: "🛡",
};

const TOP_PLAYER_COLORS = ["#fbbf24", "#22d3ee", "#4ade80", "#c084fc", "#f87171", "#60a5fa", "#34d399", "#a78bfa", "#facc15", "#38bdf8"];

function Game() {
  const fetchRankings = useServerFn(getRankedLeaderboard);
  const [rankingsLoading, setRankingsLoading] = useState(true);
  const fetchRankedProfile = useServerFn(getRankedProfile);
  const saveRankedResult = useServerFn(submitRankedResult);
  const syncCoins = useServerFn(syncRankedCoins);
  const [profileLoaded, setProfileLoaded] = useState(false);
  // Coin requests run one at a time, so a result save cannot undo a purchase.
  const walletQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const inWalletOrder = <T,>(task: () => Promise<T>): Promise<T> => {
    const run = walletQueueRef.current.then(task);
    walletQueueRef.current = run.catch(() => undefined);
    return run;
  };
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [score, setScore] = useState(0);
  const [dead, setDead] = useState(false);
  const [started, setStarted] = useState(false);
  const [showSkins, setShowSkins] = useState(false);
  const [purchase, setPurchase] = useState<null | { label: string; colors: [string, string]; avatar?: string; effect?: string; cost: number; buy: () => void }>(null);
  const [skinsTab, setSkinsTab] = useState<"THEMES" | "SKINS" | "EFFECTS" | "AVATARS">("SKINS");
  const [showSettings, setShowSettings] = useState(false);
  const [nickname, setNickname] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    return localStorage.getItem("slitherNick") || "";
  });
  const [soundVol, setSoundVol] = useState<number>(() => {
    if (typeof window === "undefined") return 70;
    return Number(localStorage.getItem("slitherSound") ?? 70);
  });
  const [musicVol, setMusicVol] = useState<number>(() => {
    if (typeof window === "undefined") return 50;
    return Number(localStorage.getItem("slitherMusic") ?? 50);
  });
  const [defeats, setDefeats] = useState(0);
  const defeatsRef = useRef(0);

  const [skinId, setSkinId] = useState<string>(() => {
    if (typeof window === "undefined") return "cyan";
    return localStorage.getItem("slitherSkin") || "cyan";
  });
  const [themeId, setThemeId] = useState<string>(() => {
    if (typeof window === "undefined") return "skin";
    return localStorage.getItem("slitherTheme") || "skin";
  });
  const [avatarId, setAvatarId] = useState<string>(() => {
    if (typeof window === "undefined") return "none";
    return localStorage.getItem("slitherAvatar") || "none";
  });
  const [effectId, setEffectId] = useState<EffectId>(() => {
    if (typeof window === "undefined") return "none";
    return (localStorage.getItem("slitherEffect") as EffectId) || "none";
  });
  const [mapId, setMapId] = useState<string>(() => {

    if (typeof window === "undefined") return "open";
    return localStorage.getItem("slitherMap") || "open";
  });
  const [stats, setStats] = useState<Stats>({ best: 0, longest: 0, games: 0, mostKills: 0 });
  const [coins, setCoins] = useState(0);
  const [owned, setOwned] = useState<string[]>([]);
  const [lastPayout, setLastPayout] = useState(0);
  const [shopMsg, setShopMsg] = useState("");
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [myRanked, setMyRanked] = useState<{ name: string; best: number } | null>(null);
  const [matchBoard, setMatchBoard] = useState<BoardRow[]>([]);
  const [showStatsPanel, setShowStatsPanel] = useState(false);
  const [rankStatus, setRankStatus] = useState("RANKED READY");
  const [xp, setXp] = useState(0);
  const playerLevel = usePlayerLevel().level;
  const levelRef = useRef(playerLevel);
  levelRef.current = playerLevel;
  const [eatSound, setEatSound] = useState(true);
  const [killSound, setKillSound] = useState(true);
  useEffect(() => { setKillSound(localStorage.getItem("slitherKillSound") !== "off"); }, []);
  useEffect(() => { setEatSound(localStorage.getItem("slitherEatSound") !== "off"); }, []);
  const playerKeyRef = useRef("");
  const matchStartRef = useRef(0);
  const [matchTime, setMatchTime] = useState(0);
  // hydrate persisted values on the client only (avoids SSR/client mismatch)
  useEffect(() => {
    setStats(loadStats());
    setCoins(readCoins());
    setOwned(readOwned());
    
    const onCoins = () => setCoins(readCoins());
    window.addEventListener(COIN_EVENT, onCoins);
    return () => window.removeEventListener(COIN_EVENT, onCoins);
  }, []);

  const [activePowers, setActivePowers] = useState<Partial<Record<PowerType, number>>>({});
  const [showServers, setShowServers] = useState(false);
  const [showCustom, setShowCustom] = useState(false);
  const [inviteCode, setInviteCode] = useState("");
  useEffect(() => wakeLiveServer(liveServerUrl()), []);
  // An invitation link (?room=CODE) opens the join screen with the code filled in.
  useEffect(() => {
    const url = new URL(window.location.href);
    const code = url.searchParams.get("room")?.toUpperCase() ?? "";
    if (!/^[A-Z0-9]{6}$/.test(code)) return;
    setInviteCode(code);
    setShowCustom(true);
    url.searchParams.delete("room");
    window.history.replaceState(window.history.state, "", url);
  }, []);
  const [showOnline, setShowOnline] = useState(false);
  const [server, setServer] = useState<string>(() => {
    if (typeof window === "undefined") return "Asia";
    return localStorage.getItem("slitherServer") || "Asia";
  });

  // ---- SFX (shared engine so both game modes sound identical) ----
  const soundVolRef = useRef(soundVol);
  useEffect(() => { soundVolRef.current = soundVol; }, [soundVol]);
  // Post-death duck: quiets gameplay audio, then swells back in on respawn.
  const duckRef = useRef(1);
  const playSfx = (kind: SfxKind) => {
    const mult = kind === "death" || kind === "respawn" || kind === "click" ? 1 : duckRef.current;
    playLibSfx(kind, soundVolRef.current * mult);
  };
  const playSfxRef = useRef(playSfx);
  playSfxRef.current = playSfx;

  // UI click feedback: every control gets a soft tick and a tactile visual pop.
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest) return;
      const el = target.closest("button, [role='button'], a[href]") as HTMLElement | null;
      if (!el || (el as HTMLButtonElement).disabled) return;
      playSfxRef.current("click");
      el.classList.remove("ui-pop");
      void el.offsetWidth;
      el.classList.add("ui-pop");
      window.setTimeout(() => el.classList.remove("ui-pop"), 260);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, []);



  // Persistent global rankings, backed by online storage.
  type TopPlayer = { level: number; name: string; flag: string; color: string; score: number };
  const [topPlayers, setTopPlayers] = useState<TopPlayer[]>([]);
  const [joinFeed, setJoinFeed] = useState<{ id: number; text: string }[]>([]);

  const refreshRankings = async () => {
    const result = await fetchRankings();
    setTopPlayers(result.players.map((p, i) => ({
      name: p.display_name,
      flag: i < 3 ? ["🥇", "🥈", "🥉"][i] : "🌍",
      color: TOP_PLAYER_COLORS[i % TOP_PLAYER_COLORS.length],
      score: p.best_score,
      level: levelInfo(p.xp).level,
    })));
  };

  useEffect(() => {
    const playerKey = getRankedPlayerKey();
    playerKeyRef.current = playerKey;
    if (!playerKey) return;
    withTimeout(Promise.all([fetchRankedProfile({ data: { playerKey } }), fetchRankings()]))
      .then(([profileResult, leaderboardResult]) => {
        const profile = profileResult.profile;
        if (profile) {
          const synced: Stats = {
            best: profile.best_score,
            longest: profile.longest_snake,
            games: profile.games_played,
            mostKills: profile.most_kills,
          };
          setStats(synced);
          setXp(profile.xp);
          setServerXp(profile.xp, false);
          setMyRanked({ name: profile.display_name, best: profile.best_score });
          writeServerCoins(profile.coins);
        } else if (localStorage.getItem(PENDING_KEY) === null) {
          // Keep coins earned before the first ranked profile exists.
          addPending(readCoins());
        }
        setProfileLoaded(true);
        setTopPlayers(leaderboardResult.players.map((p, i) => ({
          name: p.display_name,
          flag: i < 3 ? ["🥇", "🥈", "🥉"][i] : "🌍",
          color: TOP_PLAYER_COLORS[i % TOP_PLAYER_COLORS.length],
          score: p.best_score,
      level: levelInfo(p.xp).level,
        })));
      })
      .catch(() => setRankStatus("OFFLINE PROGRESS"))
      .finally(() => setRankingsLoading(false));
  }, []);

  useEffect(() => setPlaying(started && !dead), [started, dead]);
  useEffect(() => { void initOwnAds(); }, []);

  // Ads appear only after a match: never during play, and not after the very first one.
  const deathsRef = useRef(0);
  const lastAdRef = useRef(0);
  const adBusyRef = useRef(false);
  useEffect(() => { if (dead) deathsRef.current++; }, [dead]);
  // Resume after death: the result is held back until the player gives up the match,
  // so a resumed match is saved and rewarded only once.
  const [reviveOffer, setReviveOffer] = useState(false);
  const revivedRef = useRef(false);
  const settleRef = useRef<null | (() => void)>(null);
  const resumeRef = useRef<() => void>(() => {});
  const settleHeld = () => { settleRef.current?.(); setReviveOffer(false); };
  useEffect(() => {
    const save = () => settleRef.current?.();
    window.addEventListener("pagehide", save);
    return () => window.removeEventListener("pagehide", save);
  }, []);
  const afterAd = async (next: () => void) => {
    if (adBusyRef.current) return;
    adBusyRef.current = true;
    if (hasAds() && deathsRef.current > 1 && Date.now() - lastAdRef.current > 90_000) {
      await showInterstitial();
      lastAdRef.current = Date.now();
    }
    adBusyRef.current = false;
    next();
  };
  const [adCoinsAt, setAdCoinsAt] = useState(0);
  const [adNote, setAdNote] = useState("");
  useEffect(() => { setAdCoinsAt(Number(localStorage.getItem("slitherAdCoinsAt")) || 0); }, []);
  const watchForCoins = async () => {
    if (adBusyRef.current) return;
    if (Date.now() - adCoinsAt < 180_000) { setAdNote("Next reward in a few minutes"); return; }
    adBusyRef.current = true;
    const earned = await showReward();
    adBusyRef.current = false;
    if (!earned) { setAdNote("No ad available right now"); return; }
    adjustCoins(500);
    lastAdRef.current = Date.now();
    setAdCoinsAt(Date.now());
    localStorage.setItem("slitherAdCoinsAt", String(Date.now()));
    setAdNote("✓ 500 coins added");
  };
  useEffect(() => { setAdNote(""); }, [dead, showSkins]);
  const watchToResume = async () => {
    if (adBusyRef.current || !settleRef.current) return;
    adBusyRef.current = true;
    const earned = await showReward();
    adBusyRef.current = false;
    if (!earned) { setAdNote("No ad available right now"); return; }
    revivedRef.current = true;
    settleRef.current = null;
    lastAdRef.current = Date.now();
    setReviveOffer(false);
    setDead(false);
    resumeRef.current();
  };

  // Send purchases and Custom Match earnings to the server while in the menus.
  useEffect(() => {
    const playerKey = playerKeyRef.current;
    if (!profileLoaded || started || showCustom || !playerKey || !readPending()) return;
    inWalletOrder(async () => {
      const delta = readPending();
      if (!delta) return;
      const result = await syncCoins({ data: { playerKey, delta } });
      if (!result.ok) return;
      addPending(-delta); // keeps anything added while the request was in flight
      writeServerCoins(result.coins);
    }).catch(() => undefined); // retried on the next coin change or visit
  }, [profileLoaded, coins, started, showCustom]);

  useEffect(() => {
    if (!started || dead) return;
    const t = setInterval(() => {
      setTopPlayers((prev) => {
        return [...prev].sort((a, b) => b.score - a.score);
      });
      refreshRankings().catch(() => undefined);
    }, 12000);
    return () => clearInterval(t);
  }, [started, dead]);

  // Standings of the match on screen, read from the snakes themselves.
  useEffect(() => {
    if (!started || dead) return;
    const update = () => {
      const st = stateRef.current;
      if (!st) return;
      setMatchBoard(topRows([st.player, ...st.enemies].filter((s) => s.alive).map((s, i) => ({
        key: s.isPlayer ? "you" : `${s.name}-${i}`, name: s.name ?? "Player", you: Boolean(s.isPlayer),
        level: s.isPlayer ? levelRef.current : s.level, score: Math.max(0, s.length - START_LEN),
      }))));
    };
    update();
    const timer = setInterval(update, 500);
    return () => clearInterval(timer);
  }, [started, dead]);

  const stateRef = useRef<{
    player: Snake;
    enemies: Snake[];
    food: Food[];
    powerups: PowerUp[];
    obstacles: Obstacle[];
    mapSize: number;
    mouse: Vec | null;
    steer: Vec | null;
    boost: boolean;
    cam: Vec;
  } | null>(null);


  useEffect(() => {
    if (!started) return;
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
      const logicalScale = renderScale / GAME_VIEW_SCALE;
      ctx.setTransform(logicalScale, 0, 0, logicalScale, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const map = MAPS.find((m) => m.id === mapId) ?? MAPS[0];
    const skin = SKINS.find((s) => s.id === skinId) ?? SKINS[0];
    const mapSize = largerArenaSize(map.size) * ARENA_SCALE;
    const cxWorld = mapSize / 2;
    const cyWorld = mapSize / 2;
    const arenaR = mapSize / 2 - 40;
    const inArena = (x: number, y: number, pad = 0) => {
      const dx = x - cxWorld, dy = y - cyWorld;
      const rr = arenaR - pad;
      return dx * dx + dy * dy < rr * rr;
    };
    const randInArena = (pad = 40) => {
      // rejection sample so spawns land inside the circle
      for (let i = 0; i < 40; i++) {
        const x = rand(pad, mapSize - pad);
        const y = rand(pad, mapSize - pad);
        if (inArena(x, y, pad)) return { x, y };
      }
      return { x: cxWorld, y: cyWorld };
    };
    const obstacles = map.obstacles(mapSize).filter((o) => inArena(o.x, o.y, o.r + 20));

    const spawnPlayer = randInArena(300);
    const player = makeSnake(mapSize, true, resolveColors(themeId, skinId), skin.flag);
    // re-place player inside circle
    for (let i = 0; i < player.segments.length; i++) {
      player.segments[i] = { x: spawnPlayer.x - i * SEG_SPACING, y: spawnPlayer.y };
    }
    player.name = nickname.trim() || "You";
    const av = AVATARS.find((a) => a.id === avatarId);
    if (av && av.emoji) player.avatar = av.emoji;
    const enemies: Snake[] = [];
    const baseEnemyCount = map.size < 3500 ? 12 : map.size < 5500 ? 24 : 40;
    const enemyCount = Math.round(baseEnemyCount * BOT_COUNT_MULTIPLIER);
    const takenNames = new Set([player.name]);
    // Names, levels and size for a bot, placed where it cannot surprise the player.
    const setUpBot = (bot: Snake, index: number) => {
      bot.name = botName(takenNames);
      bot.level = botLevel();
      bot.size *= botScale(bot.length);
      bot.skilled = isSkilledBot(index);
      for (let attempt = 0; attempt < 200; attempt++) {
        const at = randInArena(Math.max(200, bot.length * SEG_SPACING));
        for (let k = 0; k < bot.segments.length; k++) bot.segments[k] = { x: at.x - k * SEG_SPACING, y: at.y };
        if (isSafeSpawn(bot.segments, [player])) break;
      }
      return bot;
    };
    for (let i = 0; i < enemyCount; i++) enemies.push(setUpBot(makeSnake(mapSize, false, pickRandomColors(), undefined, i), i));

    const food: Food[] = [];
    // circle area is ~pi/4 of square, so reduce food count proportionally
    const foodCount = Math.round(((Math.PI * arenaR * arenaR)) / 32000 * FOOD_DENSITY_MULTIPLIER / ARENA_SCALE);
    const makeFood = createRandomFoodSpawner(() => randInArena(110));
    for (let i = 0; i < foodCount; i++) food.push(makeFood());
    const foodIndex = new SpatialGrid<Food>(128);
    const bodyIndex = new SpatialGrid<{ snake: Snake; index: number }>(80);
    const activeFood = new Set(food);
    const foodPositions = new Map<Food, number>();
    const appendFood = (item: Food) => {
      foodPositions.set(item, food.length);
      food.push(item);
      activeFood.add(item);
      foodIndex.add(item.x, item.y, item);
    };
    const rebuildFoodIndex = () => {
      foodIndex.clear();
      activeFood.clear();
      foodPositions.clear();
      for (let i = 0; i < food.length; i++) {
        const item = food[i];
        if (!item) continue;
        foodIndex.add(item.x, item.y, item);
        activeFood.add(item);
        foodPositions.set(item, i);
      }
    };
    rebuildFoodIndex();
    // Far beyond any screen. Twice the bots would otherwise cost twice the work.
    const DISTANT = 3000;
    const isDistant = (point: Vec | undefined) => {
      const head = player.segments[0];
      return Boolean(point && head) && Math.abs(point!.x - head!.x) + Math.abs(point!.y - head!.y) > DISTANT;
    };
    const rebuildBodyIndex = () => {
      bodyIndex.clear();
      for (const snake of [player, ...enemies]) {
        if (!snake.alive) continue;
        // Head, middle and tail must all be distant, so a long body reaching nearby still collides.
        const parts = snake.segments;
        if (isDistant(parts[0]) && isDistant(parts[parts.length >> 1]) && isDistant(parts[parts.length - 1])) continue;
        for (let i = 0; i < snake.segments.length; i += 2) {
          const segment = snake.segments[i];
          if (segment) bodyIndex.add(segment.x, segment.y, { snake, index: i });
        }
      }
    };
    const removeFood = (item: Food) => {
      if (!activeFood.delete(item)) return false;
      foodIndex.remove(item.x, item.y, item);
      const index = foodPositions.get(item);
      const lastItem = food.pop();
      foodPositions.delete(item);
      if (index !== undefined && lastItem && index < food.length) {
        food[index] = lastItem;
        foodPositions.set(lastItem, index);
      }
      return true;
    };
    rebuildBodyIndex();
    const powerups: PowerUp[] = [];
    const spawnPower = () => {
      const types: PowerType[] = ["speed", "magnet", "shield"];
      const p = randInArena(100);
      powerups.push({ x: p.x, y: p.y, type: types[Math.floor(Math.random() * types.length)] });
    };
    for (let i = 0; i < 6; i++) spawnPower();
    powerups[0].type = "magnet";


    // ---- Effect particle system (high-graphics trails/auras) ----
    const particles: Particle[] = [];
    const emitEffect = (s: Snake, dt: number) => {
      if (!s.alive || effectId === "none") return;
      emitParticles(particles, effectId, s, dt);
    };

    const updateAndDrawParticles = (dt: number, cam: Vec) =>
      drawParticles(ctx, particles, dt, viewWidth / 2 - cam.x, viewHeight / 2 - cam.y, viewWidth, viewHeight);


    stateRef.current = {
      player,
      enemies,
      food,
      powerups,
      obstacles,
      mapSize,
      mouse: null,
      steer: null,
      boost: false,
      cam: { x: player.segments[0].x, y: player.segments[0].y },
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const state = stateRef.current;
      if (state) state.mouse = { x: e.clientX * GAME_VIEW_SCALE, y: e.clientY * GAME_VIEW_SCALE };
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      if (e.target instanceof Element && e.target.closest("button,input,select,textarea,[role='button']")) return;
      const state = stateRef.current;
      if (state) state.boost = true;
    };
    const onUp = (e: PointerEvent) => { const state = stateRef.current; if (e.pointerType === "mouse" && state) state.boost = false; };
    let last = performance.now();
    let accumulator = 0;
    const releaseControls = () => {
      stickRef.current?.reset();
    };
    releaseControls(); // a new match never inherits a held finger
    const onVisibilityChange = () => {
      if (document.hidden) releaseControls();
      last = performance.now();
      accumulator = 0;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" || (e.target instanceof HTMLElement && e.target.closest("button,input,select,textarea"))) return;
      e.preventDefault();
      const state = stateRef.current;
      if (state) state.boost = true;
    };
    const onKeyUp = (e: KeyboardEvent) => { if (e.code === "Space") { const state = stateRef.current; if (state) state.boost = false; } };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("blur", releaseControls);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    document.addEventListener("visibilitychange", onVisibilityChange);

    const dropFood = (s: Snake) => {
      if (s.isPlayer && hasAds() && !revivedRef.current) return;
      for (let i = 0; i < s.segments.length; i += 3) {
        const dropped: Food = {
          x: s.segments[i].x + rand(-8, 8),
          y: s.segments[i].y + rand(-8, 8),
          r: rand(4, 7),
          color: s.color,
          value: 4.5,
          kind: "mass",
        };
        appendFood(dropped);
      }
    };

    const updateSnake = (s: Snake, dt: number) => {
      if (!s.alive) return;
      // decrement power timers
      for (const k of Object.keys(s.powers) as PowerType[]) {
        s.powers[k] = (s.powers[k] ?? 0) - dt;
        if ((s.powers[k] ?? 0) <= 0) delete s.powers[k];
      }

      let d = s.targetAngle - s.angle;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      // Bots deliberately turn and react less precisely than the player.
      const turn = s.isPlayer ? TURN_RATE : TURN_RATE * 0.58 * BOT_SKILL_MULTIPLIER * (s.ai?.traits.veryEasy ? 0.65 : 1) * (s.skilled ? 1.5 : 1);
      const stepScale = dt / (1000 / 60);
      s.angle += Math.max(-turn * stepScale, Math.min(turn * stepScale, d));

      const speedMult = s.powers.speed ? 1.35 : 1;
      const botSlow = s.isPlayer ? 1 : 0.82;
      s.speed = (s.boosting && s.length > START_LEN ? BOOST_SPEED : BASE_SPEED) * speedMult * botSlow;



      const head = s.segments[0];
      const nx = head.x + Math.cos(s.angle) * s.speed * stepScale;
      const ny = head.y + Math.sin(s.angle) * s.speed * stepScale;
      s.segments.unshift({ x: nx, y: ny });
      while (s.segments.length > s.length) s.segments.pop();

      if (s.boosting && s.length > START_LEN) {
        if (Math.random() < 0.08) {
          s.length -= 1;
          const tail = s.segments[s.segments.length - 1];
          const dropped: Food = { x: tail.x, y: tail.y, r: 5, color: s.color, value: 3, kind: "mass" };
          appendFood(dropped);
        }
      }

      // circular boundary
      {
        const dx = nx - cxWorld, dy = ny - cyWorld;
        if (dx * dx + dy * dy > arenaR * arenaR) {
          if (s.powers.shield) {
            s.angle = Math.atan2(cyWorld - ny, cxWorld - nx);
          } else {
            s.alive = false;
            dropFood(s);
            if (s.isPlayer) playSfxRef.current("death");
            return;
          }
        }
      }


      // obstacles
      for (const o of obstacles) {
        const dx = nx - o.x;
        const dy = ny - o.y;
        const r = o.r + s.size;
        if (dx * dx + dy * dy < r * r) {
          if (s.powers.shield) {
            s.angle += Math.PI;
          } else {
            s.alive = false;
            dropFood(s);
            if (s.isPlayer) playSfxRef.current("death");
            return;
          }
        }
      }
    };

    const aiSteer = (s: Snake, dt: number) => {
      if (!s.ai) return;
      s.ai.changeIn -= dt / ((1000 / 60) * BOT_THINK_INTERVAL);
      s.ai.boostCd -= dt;
      const head = s.segments[0];

      // Forgiving bots react slowly, wander, and never anticipate player bodies.
      if (s.ai.traits.veryEasy) {
        s.boosting = false;
        if (s.ai.changeIn <= 0) {
          let nearest: Food | undefined;
          let distance = Infinity;
          for (const hit of foodIndex.nearby(head.x, head.y, 140)) {
            const d = (hit.x - head.x) ** 2 + (hit.y - head.y) ** 2;
            if (d < distance) { nearest = hit.value; distance = d; }
          }
          s.targetAngle = nearest && Math.random() < 0.5
            ? Math.atan2(nearest.y - head.y, nearest.x - head.x) + rand(-0.65, 0.65)
            : s.angle + rand(-1, 1);
          if (Math.hypot(head.x - cxWorld, head.y - cyWorld) > arenaR - 80) {
            s.targetAngle = Math.atan2(cyWorld - head.y, cxWorld - head.x);
          }
          s.ai.changeIn = rand(7, 15);
        }
        return;
      }

      if (!s.skilled) {
        const heading = casualSteer(
          { x: head.x, y: head.y, angle: s.angle },
          bodyIndex.nearby(head.x, head.y, 170).filter((hit) => hit.value.snake !== s && hit.value.snake.alive),
          player.alive && !player.powers.shield ? { ...player.segments[0]!, angle: player.angle } : null,
          botMind(s.name ?? "", performance.now()),
        );
        if (heading !== null) { s.targetAngle = heading; s.boosting = false; return; }
      }
      if (s.skilled) {
        const choice = smartSteer({
          x: head.x, y: head.y, angle: s.angle, length: s.length, centre: { x: cxWorld, y: cyWorld }, radius: arenaR,
          food: foodIndex.nearby(head.x, head.y, 450).map((hit) => hit.value),
          bodies: bodyIndex.nearby(head.x, head.y, 380).filter((hit) => hit.value.snake !== s && hit.value.snake.alive),
          prey: [player, ...enemies].filter((o) => o !== s && o.alive && !o.powers.shield)
            .map((o) => ({ ...o.segments[0]!, angle: o.angle, length: o.length })),
        });
        s.targetAngle = choice.angle;
        s.boosting = choice.boost;
        return;
      }

      // 1. Threat avoidance: scan nearby bodies and choose a safer line.
      let avoidX = 0, avoidY = 0, danger = 0;
      const senseR = (150 + s.size * 3) * BOT_SKILL_MULTIPLIER;
      for (const hit of bodyIndex.nearby(head.x, head.y, senseR)) {
        const other = hit.value.snake;
        if (other === s || !other.alive || hit.value.index % 6 !== 0) continue;
        const dx = head.x - hit.x;
        const dy = head.y - hit.y;
        const d2 = dx * dx + dy * dy;
        if (d2 > 1) {
          const w = 1 / d2;
          avoidX += dx * w;
          avoidY += dy * w;
          danger += w;
        }
      }

      // 2. Food: value-aware targeting without perfect omniscience.
      let best: Food | null = null;
      let bestScore = 0;
      for (const hit of foodIndex.nearby(head.x, head.y, 390 * BOT_SKILL_MULTIPLIER)) {
        const f = hit.value;
        const dx = f.x - head.x;
        const dy = f.y - head.y;
        const d = dx * dx + dy * dy;
        const score = f.value / (d + 100);
        if (score > bestScore) { bestScore = score; best = f; }
      }

      if (danger > 0.00035) {
        s.targetAngle = Math.atan2(avoidY, avoidX) + rand(-0.38, 0.38);
        if (s.length > START_LEN + 20 && s.ai.boostCd <= 0 && Math.random() < 0.2) {
          s.boosting = true;
          s.ai.boostCd = 2500;
        }
      } else if (best && Math.random() > 0.3) {
        s.targetAngle = Math.atan2(best.y - head.y, best.x - head.x) + rand(-0.25, 0.25);
        s.boosting = false;
      } else if (s.ai.changeIn <= 0) {
        s.targetAngle = rand(-Math.PI, Math.PI);
        s.ai.changeIn = 60 + Math.random() * 90;
        s.boosting = false;
      }

      // circular wall avoidance
      {
        const dx = head.x - cxWorld, dy = head.y - cyWorld;
        const d = Math.hypot(dx, dy);
        if (d > arenaR - 300) {
          s.targetAngle = Math.atan2(-dy, -dx);
          if (s.length > START_LEN + 15 && s.ai.boostCd <= 0) s.boosting = true;
        }
      }

      if (s.boosting && s.length <= START_LEN + 5) s.boosting = false;
    };



    const eatCheck = (s: Snake) => {
      if (!s.alive) return;
      const head = s.segments[0];
      const magnetR = s.powers.magnet ? MAGNET_RADIUS : 0;
      const range = pickupRadius(s.size, 11);
      for (const hit of foodIndex.nearby(head.x, head.y, Math.max(range, magnetR))) {
        const f = hit.value;
        if (!activeFood.has(f)) continue;
        const dx = f.x - head.x;
        const dy = f.y - head.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < Math.max(pickupRadius(s.size, f.r), magnetR) ** 2) {
          s.length += f.value;
          s.size = Math.min(28, START_SNAKE_SIZE + s.length / 48);
          if (s.isPlayer) playSfxRef.current(foodEatingSound(f.kind));
          removeFood(f);
        }
      }
      // powerups
      for (let i = powerups.length - 1; i >= 0; i--) {
        const p = powerups[i];
        const dx = p.x - head.x;
        const dy = p.y - head.y;
        if (dx * dx + dy * dy < (s.size + 14) * (s.size + 14)) {
          s.powers[p.type] = p.type === "magnet" ? MAGNET_DURATION_MS : POWER_DURATION;
          if (s.isPlayer) playSfxRef.current("bigEat");
          powerups.splice(i, 1);
        }
      }
    };

    const collisionCheck = () => {
      const all = [player, ...enemies];
      for (const s of all) {
        if (!s.alive) continue;
        const head = s.segments[0];
        for (const hit of bodyIndex.nearby(head.x, head.y, s.size + 28)) {
          const other = hit.value.snake;
          if (other === s || !other.alive || hit.value.index < 4 || hit.value.index % 2 !== 0) continue;
          const dx = hit.x - head.x;
          const dy = hit.y - head.y;
          const radius = s.size + other.size;
          if (dx * dx + dy * dy < radius * radius) {
            if (s.powers.shield) {
              s.angle += Math.PI;
              delete s.powers.shield;
            } else {
              s.alive = false;
              dropFood(s);
              if (other.isPlayer) {
                defeatsRef.current += 1;
                setDefeats(defeatsRef.current);
                addCoins(COINS_PER_KILL);
                playSfxRef.current("kill");
              } else if (s.isPlayer) {
                playSfxRef.current("death");
              }
            }
            break;
          }
        }
      }
    };

    const drawGrid = (cam: Vec) => {
      const step = 64;
      const ox = -(((cam.x - viewWidth / 2) % (step * 2)) + step * 2);
      const oy = -(((cam.y - viewHeight / 2) % (step * 2)) + step * 2);
      for (let y = oy; y < viewHeight + step * 2; y += step) {
        for (let x = ox; x < viewWidth + step * 2; x += step) {
          const gx = Math.round((x - ox) / step);
          const gy = Math.round((y - oy) / step);
          ctx.fillStyle = (gx + gy) % 2 === 0 ? "#57ae4e" : "#4fa347";
          ctx.fillRect(x, y, step, step);
        }
      }
    };

    const fx = createArenaFx(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    const drawSnake = (s: Snake, cam: Vec, time: number) => {
      const at = between(s.segments, 0);
      fx.track(s.isPlayer ? "local-player" : s.name ?? "bot", at, s.length - START_LEN, s.alive, s.color, Boolean(s.isPlayer), time);
      if (!s.alive) return;
      const offX = viewWidth / 2 - cam.x;
      const offY = viewHeight / 2 - cam.y;
      drawSnakeModel(ctx, {
        id: s.isPlayer ? "local-player" : s.name ?? "bot",
        points: s.segments.map((_, i) => {
          const p = between(s.segments, i);
          return { x: p.x + offX, y: p.y + offY };
        }),
        radius: s.size, angle: s.angle, score: s.length - START_LEN,
        level: s.isPlayer ? levelRef.current : s.level,
        hungry: Boolean(s.isPlayer)
          && foodAhead(foodIndex.nearby(at.x, at.y, s.size + 60), at, s.angle, s.size + 60), color: s.color, glow: s.glow,
        name: s.name,
        isSelf: s.isPlayer, flag: s.flag, avatar: s.avatar,
        shield: Boolean(s.powers.shield), boosting: Boolean(s.boosting || s.powers.speed),
      }, viewWidth, viewHeight, time);
    };

    const MINIMAP_BOX = 204;
    const minimap = document.createElement("canvas");
    let minimapAt = 0;
    let uiTick = 0;
    let shownPowers = "";
    // Drawing blends the last two physics steps so motion stays even on any screen.
    let alpha = 1;
    const between = (segments: Vec[], i: number): Vec => {
      const to = segments[i]!, from = segments[i + 1] ?? to;
      return { x: from.x + (to.x - from.x) * alpha, y: from.y + (to.y - from.y) * alpha };
    };
    let frameNumber = 0;
    const stepWorld = (dt: number) => {
      const st = stateRef.current;
      if (!st) return;
      if (st.steer) {
        st.player.targetAngle = Math.atan2(st.steer.y, st.steer.x);
      } else if (st.mouse) {
        const dx = st.mouse.x - viewWidth / 2;
        const dy = st.mouse.y - viewHeight / 2;
        if (dx !== 0 || dy !== 0) st.player.targetAngle = Math.atan2(dy, dx);
      }
      st.player.boosting = st.boost;
      frameNumber += 1;
      for (let i = frameNumber % BOT_THINK_INTERVAL; i < st.enemies.length; i += BOT_THINK_INTERVAL) {
        const bot = st.enemies[i]!;
        const slow = isDistant(bot.segments[0]);
        if (slow && Math.floor(frameNumber / BOT_THINK_INTERVAL) % 4 !== 0) continue;
        aiSteer(bot, dt * BOT_THINK_INTERVAL * (slow ? 4 : 1));
      }
      updateSnake(st.player, dt);
      for (const enemy of st.enemies) updateSnake(enemy, dt);
      eatCheck(st.player);
      for (let i = frameNumber % BOT_THINK_INTERVAL; i < st.enemies.length; i += BOT_THINK_INTERVAL) {
        const enemy = st.enemies[i];
        if (enemy) eatCheck(enemy);
      }
      if (frameNumber % 2 === 0) {
        rebuildBodyIndex();
        collisionCheck();
      }
      for (let i = 0; i < st.enemies.length; i++) {
        const enemy = st.enemies[i];
        if (enemy && !enemy.alive) {
          const replacement = setUpBot(makeSnake(mapSize, false, undefined, undefined, i), i);
          takenNames.delete(enemy.name ?? "");
          st.enemies[i] = replacement;
        }
      }
      while (food.length < foodCount) {
        const item = makeFood();
        appendFood(item);
      }
      while (powerups.length < 6) spawnPower();
      uiTick += dt;
      if (uiTick > 120) {
        uiTick -= 120;
        setScore(st.player.length - START_LEN);
        const shown = Object.entries(st.player.powers).map(([k, ms]) => `${k}${Math.ceil(ms / 1000)}`).join();
        if (shown !== shownPowers) { shownPowers = shown; setActivePowers({ ...st.player.powers }); }
      }
    };
    const loop = (t: number) => {
      const elapsed = Math.max(0, t - last);
      const dt = Math.min(32, elapsed);
      last = t;
      const st = stateRef.current;
      if (!st) { raf = requestAnimationFrame(loop); return; }
      if (document.hidden) { accumulator = 0; raf = requestAnimationFrame(loop); return; }
      const timing = advanceFixedSteps(accumulator, elapsed);
      accumulator = timing.remainderMs;
      for (let step = 0; step < timing.steps && st.player.alive; step++) stepWorld(SIMULATION_STEP_MS);
      if (quality.sample(elapsed)) resize();
      alpha = st.player.alive ? accumulator / SIMULATION_STEP_MS : 1;
      const head = between(st.player.segments, 0);
      const cameraBlend = 1 - Math.exp(-(dt / 1000) * 12);
      st.cam.x += (head.x - st.cam.x) * cameraBlend;
      st.cam.y += (head.y - st.cam.y) * cameraBlend;

      // Red danger zone OUTSIDE the circular arena
      ctx.fillStyle = "#7f1d1d";
      ctx.fillRect(0, 0, viewWidth, viewHeight);
      const offX = viewWidth / 2 - st.cam.x;
      const offY = viewHeight / 2 - st.cam.y;
      const ccx = cxWorld + offX;
      const ccy = cyWorld + offY;
      // clip playfield fill inside circular arena
      ctx.save();
      ctx.beginPath();
      ctx.arc(ccx, ccy, arenaR, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "#4fa347";
      ctx.fillRect(0, 0, viewWidth, viewHeight);
      drawGrid(st.cam);
      ctx.restore();

      // pulsing red danger border (circle)
      const borderPulse = 0.6 + Math.sin(performance.now() / 250) * 0.25;
      ctx.strokeStyle = `rgba(239, 68, 68, ${borderPulse})`;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(ccx, ccy, arenaR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = "rgba(127,29,29,0.9)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ccx, ccy, arenaR + 6, 0, Math.PI * 2);
      ctx.stroke();


      // obstacles
      for (const o of obstacles) {
        const ox = o.x + offX;
        const oy = o.y + offY;
        if (ox < -100 || oy < -100 || ox > viewWidth + 100 || oy > viewHeight + 100) continue;
        ctx.fillStyle = "#1f2937";
        ctx.strokeStyle = "rgba(148,163,184,0.6)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ox, oy, o.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // food
      for (const f of food) {
        if (f.x + offX < -120 || f.y + offY < -120 || f.x + offX > viewWidth + 120 || f.y + offY > viewHeight + 120) continue;
        const fx = f.x + offX;
        const fy = f.y + offY;
        if (fx < -20 || fy < -20 || fx > viewWidth + 20 || fy > viewHeight + 20) continue;
        drawArenaFood(ctx, f, fx, fy);
      }
      // powerups
      for (const p of powerups) {
        const px = p.x + offX;
        const py = p.y + offY;
        if (px < -40 || py < -40 || px > viewWidth + 40 || py > viewHeight + 40) continue;
        ctx.fillStyle = POWER_COLORS[p.type];
        ctx.globalAlpha = 0.3;
        ctx.beginPath();
        ctx.arc(px, py, 21, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(px, py, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#0b1220";
        ctx.font = "bold 14px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(POWER_LABEL[p.type], px, py + 1);
      }
      ctx.shadowBlur = 0;

      // Emit effect particles (player only for perf)
      emitEffect(st.player, dt);
      updateAndDrawParticles(dt, st.cam);

      for (const e of st.enemies) drawSnake(e, st.cam, t);
      drawSnake(st.player, st.cam, t);
      fx.draw(ctx, (x, y) => ({ x: x + viewWidth / 2 - st.cam.x, y: y + viewHeight / 2 - st.cam.y }), t);

      // The minimap is costly to draw, so it is refreshed ten times a second.
      const mapScale = canvas.width / viewWidth;
      const mapPixels = Math.round(MINIMAP_BOX * mapScale);
      const mc = minimap.getContext("2d");
      if (mc && (t - minimapAt > 100 || minimap.width !== mapPixels)) {
        minimapAt = t;
        minimap.width = minimap.height = mapPixels;
        mc.setTransform(mapScale, 0, 0, mapScale, 0, -(viewHeight - MINIMAP_BOX) * mapScale);
        // ---- Circular Minimap (bottom-left, aesthetic) ----
        // scales off the smaller viewport edge so phones keep it compact
        const mmSize = Math.min(
          180,
          Math.max(84, Math.min(viewWidth, viewHeight) * 0.22),
        );
        const mmPad = viewWidth < 640 ? 10 : 16;
        const mmCx = mmPad + mmSize / 2;
        const mmCy = viewHeight - mmPad - mmSize / 2;
        const mmR = mmSize / 2;
        const scale = mmSize / mapSize;

        mc.save();
        // soft outer shadow
        mc.beginPath();
        mc.arc(mmCx, mmCy, mmR + 4, 0, Math.PI * 2);
        mc.fillStyle = "rgba(0,0,0,0.28)";
        mc.fill();

        // clip to circle
        mc.beginPath();
        mc.arc(mmCx, mmCy, mmR, 0, Math.PI * 2);
        mc.clip();

        // translucent background
        mc.fillStyle = "rgba(4,18,15,0.68)";
        mc.fillRect(mmCx - mmR, mmCy - mmR, mmSize, mmSize);

        const mmX = mmCx - mmR;
        const mmY = mmCy - mmR;

        // tactical range rings and crosshair
        mc.strokeStyle = "rgba(125,255,188,0.16)";
        mc.lineWidth = 1;
        for (const ring of [0.33, 0.66]) {
          mc.beginPath();
          mc.arc(mmCx, mmCy, mmR * ring, 0, Math.PI * 2);
          mc.stroke();
        }
        mc.beginPath();
        mc.moveTo(mmCx - mmR, mmCy); mc.lineTo(mmCx + mmR, mmCy);
        mc.moveTo(mmCx, mmCy - mmR); mc.lineTo(mmCx, mmCy + mmR);
        mc.stroke();

        // rush heatmap
        const bins = 14;
        const grid = new Array(bins * bins).fill(0);
        const allSnakes = [st.player, ...st.enemies];
        for (const sn of allSnakes) {
          if (!sn.alive) continue;
          for (let i = 0; i < sn.segments.length; i += 4) {
            const seg = sn.segments[i];
            const gx = Math.min(bins - 1, Math.max(0, Math.floor((seg.x / mapSize) * bins)));
            const gy = Math.min(bins - 1, Math.max(0, Math.floor((seg.y / mapSize) * bins)));
            grid[gy * bins + gx] += 1;
          }
        }
        let maxDen = 1;
        for (const v of grid) if (v > maxDen) maxDen = v;
        const cellW = mmSize / bins;
        for (let gy = 0; gy < bins; gy++) {
          for (let gx = 0; gx < bins; gx++) {
            const v = grid[gy * bins + gx];
            if (!v) continue;
            const t = v / maxDen;
            const r = Math.round(255 * Math.min(1, t * 1.8));
            const g = Math.round(220 * (1 - Math.min(1, Math.max(0, t - 0.2) * 1.4)));
            mc.fillStyle = `rgba(${r},${g},60,${0.14 + t * 0.48})`;
            mc.beginPath();
            mc.arc(mmX + (gx + 0.5) * cellW, mmY + (gy + 0.5) * cellW, cellW * (0.3 + t * 0.5), 0, Math.PI * 2);
            mc.fill();
          }
        }

        // obstacles
        mc.fillStyle = "rgba(0,0,0,0.5)";
        for (const o of obstacles) {
          mc.fillRect(mmX + o.x * scale - 1, mmY + o.y * scale - 1, 2, 2);
        }
        // enemies
        for (const e of st.enemies) {
          if (!e.alive) continue;
          const h = e.segments[0];
          mc.fillStyle = e.color;
          mc.beginPath();
          mc.arc(mmX + h.x * scale, mmY + h.y * scale, 1.8, 0, Math.PI * 2);
          mc.fill();
        }
        // viewport rect
        const vw = viewWidth * scale;
        const vh = viewHeight * scale;
        mc.strokeStyle = "rgba(255,255,255,0.3)";
        mc.lineWidth = 1;
        mc.strokeRect(
          mmX + (st.cam.x - viewWidth / 2) * scale,
          mmY + (st.cam.y - viewHeight / 2) * scale,
          vw,
          vh,
        );
        // player tracker with pulse
        const ph = st.player.segments[0];
        const nowT = performance.now(); const pulse = 5 + Math.sin(nowT / 200) * 2;
        mc.fillStyle = "rgba(251,191,36,0.28)";
        mc.beginPath();
        mc.arc(mmX + ph.x * scale, mmY + ph.y * scale, pulse + 3, 0, Math.PI * 2);
        mc.fill();
        mc.fillStyle = "#fbbf24";
        mc.strokeStyle = "#000";
        mc.lineWidth = 1;
        mc.beginPath();
        mc.arc(mmX + ph.x * scale, mmY + ph.y * scale, 3, 0, Math.PI * 2);
        mc.fill();
        mc.stroke();

        // sweep radar line
        const sweepAng = (nowT / 1800) % (Math.PI * 2);
        const grad = mc.createLinearGradient(
          mmCx,
          mmCy,
          mmCx + Math.cos(sweepAng) * mmR,
          mmCy + Math.sin(sweepAng) * mmR,
        );
        grad.addColorStop(0, "rgba(160,255,180,0)");
        grad.addColorStop(1, "rgba(160,255,180,0.35)");
        mc.strokeStyle = grad;
        mc.lineWidth = 2;
        mc.beginPath();
        mc.moveTo(mmCx, mmCy);
        mc.lineTo(mmCx + Math.cos(sweepAng) * mmR, mmCy + Math.sin(sweepAng) * mmR);
        mc.stroke();

        mc.restore();

        // aesthetic ring border
        mc.beginPath();
        mc.arc(mmCx, mmCy, mmR, 0, Math.PI * 2);
        mc.strokeStyle = "rgba(255,255,255,0.28)";
        mc.lineWidth = 2;
        mc.stroke();
        mc.beginPath();
        mc.arc(mmCx, mmCy, mmR + 2, 0, Math.PI * 2);
        mc.strokeStyle = "rgba(0,0,0,0.35)";
        mc.lineWidth = 1;
        mc.stroke();

        mc.fillStyle = "rgba(220,255,232,0.75)";
        mc.font = "bold 8px sans-serif";
        mc.textAlign = "center";
        mc.textBaseline = "middle";
        mc.fillText("N", mmCx, mmCy - mmR + 8);
      }
      ctx.drawImage(minimap, 0, viewHeight - MINIMAP_BOX, MINIMAP_BOX, MINIMAP_BOX);

      if (!st.player.alive) {
        const s = st.player.length - START_LEN;
        setScore(s);
        const kills = defeatsRef.current;
        const length = st.player.length;
        const settle = () => {
          const prev = loadStats();
          const next: Stats = {
            best: Math.max(prev.best, s),
            longest: Math.max(prev.longest, length),
            games: prev.games + 1,
            mostKills: Math.max(prev.mostKills, kills),
          };
          try {
            localStorage.setItem("slitherBest", String(next.best));
            localStorage.setItem("slitherLongest", String(next.longest));
            localStorage.setItem("slitherGames", String(next.games));
            localStorage.setItem("slitherMostKills", String(next.mostKills));
          } catch {
            /* ignore */
          }
          setStats(next);

          const payout = matchPayout(s, kills);
          addCoins(payout);
          setLastPayout(payout);

          const playerKey = playerKeyRef.current;
          if (playerKey) {
            const totalEarned = payout + kills * COINS_PER_KILL;
            setRankStatus("SAVING RESULT");
            inWalletOrder(() => saveRankedResult({
              data: {
                playerKey,
                displayName: nickname.trim() || "Player",
                // Food is worth fractions of a point; the server takes whole numbers only.
                score: Math.floor(s),
                length: Math.floor(length),
                kills: kills,
                coinsEarned: totalEarned,
              },
            })).then((result) => {
              if (!result.ok) {
                addPending(matchReward(s, kills));
                addLocalXp(matchXp(s, kills));
                setRankStatus("SAVE FAILED");
                return;
              }
              setRankStatus("RANKED SAVED");
              setXp(result.profile.xp);
              setServerXp(result.profile.xp, true);
              setMyRanked({ name: result.profile.display_name, best: result.profile.best_score });
              writeServerCoins(result.profile.coins);
              setStats({
                best: result.profile.best_score,
                longest: result.profile.longest_snake,
                games: result.profile.games_played,
                mostKills: result.profile.most_kills,
              });
              refreshRankings().catch(() => undefined);
            }).catch(() => {
              addPending(matchReward(s, kills));
                addLocalXp(matchXp(s, kills));
              setRankStatus("OFFLINE PROGRESS");
            });
          }
        };
        if (hasAds() && !revivedRef.current) {
          settleRef.current = () => { settleRef.current = null; settle(); };
          const old = loadStats();
          setStats({ ...old, best: Math.max(old.best, s) });
          setLastPayout(matchPayout(s, kills));
          setReviveOffer(true);
        } else settle();

        // Duck gameplay audio while the death screen is up.
        duckRef.current = 0.25;
        setMatchTime(Math.max(0, Math.round((Date.now() - matchStartRef.current) / 1000)));
        setDead(true);
        return;
      }

      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    resumeRef.current = () => {
      const st = stateRef.current;
      const head = st?.player.segments[0];
      if (!st || !head) return;
      const player = st.player;
      const inward = Math.atan2(cyWorld - head.y, cxWorld - head.x);
      const over = Math.hypot(head.x - cxWorld, head.y - cyWorld) - (arenaR - 500);
      if (over > 0) {
        player.segments = player.segments.map((p) => ({ x: p.x + Math.cos(inward) * over, y: p.y + Math.sin(inward) * over }));
        player.angle = player.targetAngle = inward;
      }
      // Move close rivals away (they respawn elsewhere) and give a short shield.
      const at = player.segments[0]!;
      for (const enemy of st.enemies) {
        if (enemy.segments.some((p) => Math.hypot(p.x - at.x, p.y - at.y) < 700)) enemy.alive = false;
      }
      player.alive = true;
      player.powers = { shield: 5000 };
      st.mouse = null;
      stickRef.current?.reset();
      duckRef.current = 1;
      accumulator = 0;
      last = performance.now();
      raf = requestAnimationFrame(loop);
    };

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("blur", releaseControls);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [started, skinId, mapId, avatarId, themeId, effectId]);

  // touch joystick: first finger steers, any extra finger boosts
  const stickBaseRef = useRef<HTMLDivElement>(null);
  const stickKnobRef = useRef<HTMLDivElement>(null);
  const stickHintRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef<ReturnType<typeof createTouchStick> | null>(null);
  stickRef.current ??= createTouchStick(
    () => stateRef.current,
    () => ({ base: stickBaseRef.current, knob: stickKnobRef.current, hint: stickHintRef.current }),
  );
  const handleJoyStart = (e: React.TouchEvent) => stickRef.current?.start(Array.from(e.changedTouches));
  const handleJoyMove = (e: React.TouchEvent) => stickRef.current?.move(Array.from(e.changedTouches));
  const handleJoyEnd = (e: React.TouchEvent) => stickRef.current?.end(Array.from(e.changedTouches));


  const restart = () => {
    settleHeld();
    revivedRef.current = false;
    setDead(false);
    setStarted(false);
    setActivePowers({});
    setDefeats(0);
    defeatsRef.current = 0;
    playSfxRef.current("respawn");
    duckFor(900, (m) => { duckRef.current = m; });
    matchStartRef.current = Date.now();
    setTimeout(() => setStarted(true), 50);
  };
  const startGame = () => {
    settleHeld();
    revivedRef.current = false;
    setShowOnline(false);
    setDefeats(0);
    defeatsRef.current = 0;
    duckRef.current = 1;
    matchStartRef.current = Date.now();
    setStarted(true);
  };
  const startOnline = () => {
    if (shouldStartPractice(liveServerUrl())) { startGame(); return; }
    setDead(false);
    setStarted(false);
    setShowCustom(false);
    if (!playerKeyRef.current) playerKeyRef.current = getRankedPlayerKey();
    setShowOnline(true);
  };

  // ---- shop: locked cosmetics can be unlocked with gold coins ----
  const tierOf = (index: number, total: number, key?: string) => ({
    ...RARITY[rarityFor(index, total, key)], price: priceFor(index, total, key),
  });
  const isOwned = (kind: string, id: string, index: number) =>
    index === 0 || owned.includes(itemKey(kind, id));
  const tryUnlock = (
    kind: string, id: string, index: number, total: number, select: () => void,
    look: { label: string; colors: [string, string]; avatar?: string; effect?: string },
  ) => {
    // Read storage, not React state, so a fast double tap cannot charge twice.
    const ownedNow = readOwned();
    const balance = readCoins();
    if (index === 0 || ownedNow.includes(itemKey(kind, id))) {
      select();
      return;
    }
    const cost = priceFor(index, total, itemKey(kind, id));
    // Nothing is charged until the player confirms.
    setPurchase({ ...look, cost, buy: () => buyItem(kind, id, cost, select) });
  };

  const buyItem = (kind: string, id: string, cost: number, select: () => void) => {
    const ownedNow = readOwned();
    if (ownedNow.includes(itemKey(kind, id))) { select(); return; }
    if (readCoins() < cost) return;
    adjustCoins(-cost);
    const next = [...ownedNow, itemKey(kind, id)];
    setOwned(next);
    writeOwned(next);
    select();
    setShopMsg(`Unlocked for ${cost} 🪙`);
    setTimeout(() => setShopMsg(""), 2000);
  };


  const exitToMenu = () => {
    // Kill coins from an abandoned match are never part of a ranked result.
    if (started && !dead) addPending(defeatsRef.current * COINS_PER_KILL);
    setShowSettings(false);
    setDead(false);
    setStarted(false);
    setActivePowers({});
  };

  const selectedSkin = SKINS.find((s) => s.id === skinId) ?? SKINS[0];


  return (
    <div
      className="relative h-screen w-screen overflow-hidden bg-[#4fa347] text-white select-none"
      style={{ touchAction: "none" }}
    >
      <canvas ref={canvasRef} className="block h-full w-full cursor-crosshair" />

      {started && !dead && (
        <>
          <FirstMatchHint />
          <MiniBoard title="THIS MATCH" note="AI PRACTICE" rows={matchBoard} />

          {/* Live join feed — persistent world feel */}
          <div className="pointer-events-none absolute right-2 top-28 flex max-w-[60vw] flex-col items-end gap-1 sm:right-3 sm:top-40 sm:max-w-none">
            {joinFeed.map((j) => (
              <div key={j.id} className="truncate rounded-full bg-black/40 px-2.5 py-1 text-[11px] font-bold text-white/90 ring-1 ring-white/10 animate-in fade-in slide-in-from-right sm:px-3 sm:text-[12px]">
                {j.text}
              </div>
            ))}
          </div>

          {/* Active powers */}
          <div className="pointer-events-none absolute left-14 top-2 flex flex-row flex-wrap gap-1 sm:left-16 sm:top-3">
            {(Object.keys(activePowers) as PowerType[]).map((k) => (
              <div
                key={k}
                className="flex items-center gap-1.5 rounded-full bg-black/40 px-2 py-1 text-[12px]"
                style={{ boxShadow: `0 0 10px ${POWER_COLORS[k]}` }}
              >
                <span>{POWER_LABEL[k]}</span>
                <span className="text-white/90">
                  {Math.max(0, Math.ceil((activePowers[k] ?? 0) / 1000))}s
                </span>
              </div>
            ))}
          </div>

          {/* Settings button — top-left, smaller */}
          <button
            onClick={() => setShowSettings(true)}
            className="arena-settings-control absolute left-2 top-2 z-20 sm:left-3 sm:top-3"
            aria-label="Settings"
          >
            <Settings aria-hidden="true" />
          </button>

          <HudStats length={score} kills={defeats} />
          <BoostButton onBoost={(on) => { if (stateRef.current) stateRef.current.boost = on; }} />

          {/* touch surface: first finger steers (joystick), any extra finger = boost */}
          <div
            onTouchStart={handleJoyStart}
            onTouchMove={handleJoyMove}
            onTouchEnd={handleJoyEnd}
            onTouchCancel={handleJoyEnd}
            className="absolute inset-0 z-10"
            style={{ touchAction: "none" }}
          />
          <div ref={stickBaseRef} className="pointer-events-none absolute left-0 top-0 z-20 -ml-[60px] -mt-[60px] h-[120px] w-[120px] rounded-full border-2 border-white/40 bg-white/10" style={{ display: "none" }} />
          <div ref={stickKnobRef} className="pointer-events-none absolute left-0 top-0 z-20 -ml-[25px] -mt-[25px] h-[50px] w-[50px] rounded-full bg-yellow-300/80" style={{ display: "none" }} />
          <div ref={stickHintRef} className="pointer-events-none absolute bottom-24 left-1/2 -translate-x-1/2 rounded-full bg-black/50 px-3 py-1 text-[12px] font-bold text-white/80" style={{ display: "none" }}>
            tap with a 2nd finger to BOOST
          </div>

        </>
      )}

      {/* Servers modal */}
      {showServers && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/60 p-4 backdrop-blur">
          <div className="w-full max-w-sm rounded-3xl bg-gradient-to-b from-[#7fc94a] to-[#4fa347] p-6 shadow-2xl ring-4 ring-[#2b6b23]">
            <h2 className="mb-4 text-center text-2xl font-black text-white drop-shadow">🌍 SERVERS</h2>
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: "Asia", flag: "🌏", ping: 24 },
                { id: "Europe", flag: "🇪🇺", ping: 42 },
                { id: "N. America", flag: "🌎", ping: 78 },
                { id: "S. America", flag: "🌎", ping: 96 },
                { id: "Africa", flag: "🌍", ping: 110 },
                { id: "Oceania", flag: "🇦🇺", ping: 130 },
              ].map((s) => (
                <button
                  key={s.id}
                  onClick={() => {
                    setServer(s.id);
                    try { localStorage.setItem("slitherServer", s.id); } catch { /* ignore */ }
                  }}
                  className={`flex flex-col items-center gap-1 rounded-xl px-2 py-3 text-xs font-bold transition ${
                    server === s.id ? "bg-yellow-400 text-green-900 ring-2 ring-white" : "bg-white/20 text-white hover:bg-white/30"
                  }`}
                >
                  <span className="text-2xl">{s.flag}</span>
                  <span>{s.id}</span>
                  <span className="opacity-70">{s.ping}ms</span>
                </button>
              ))}
            </div>
            <button
              onClick={() => setShowServers(false)}
              className="mt-6 w-full rounded-full bg-yellow-400 py-3 font-black text-green-900 shadow-[0_4px_0_#a16207] active:translate-y-0.5 active:shadow-[0_2px_0_#a16207]"
            >
              DONE
            </button>
          </div>
        </div>
      )}

      {/* Settings modal (available always) */}
      {showSettings && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/60 p-4 backdrop-blur">
          <div className="max-h-full w-full max-w-sm overflow-y-auto overscroll-contain rounded-3xl bg-gradient-to-b from-[#7fc94a] to-[#4fa347] p-6 shadow-2xl ring-4 ring-[#2b6b23]">
            <h2 className="mb-4 text-center text-2xl font-black text-white drop-shadow">SETTINGS</h2>
            <div className="space-y-4">
              <div>
                <div className="mb-1 flex justify-between text-sm font-bold text-white">
                  <span>🔊 Sound</span><span>{soundVol}%</span>
                </div>
                <input
                  type="range" min={0} max={100} value={soundVol}
                  onChange={(e) => {
                    const v = Number(e.target.value); setSoundVol(v);
                    try { localStorage.setItem("slitherSound", String(v)); } catch { /* ignore */ }
                  }}
                  className="w-full accent-yellow-400"
                />
              </div>
              <label className="flex items-center justify-between text-sm font-bold text-white">
                <span>🍔 Food sounds</span>
                <input type="checkbox" className="h-5 w-5 accent-yellow-400" checked={eatSound}
                  onChange={(e) => {
                    setEatSound(e.target.checked);
                    try { localStorage.setItem("slitherEatSound", e.target.checked ? "on" : "off"); } catch { /* ignore */ }
                  }} />
              </label>
              <label className="flex items-center justify-between text-sm font-bold text-white">
                <span>💥 Kill sounds</span>
                <input type="checkbox" className="h-5 w-5 accent-yellow-400" checked={killSound}
                  onChange={(e) => {
                    setKillSound(e.target.checked);
                    try { localStorage.setItem("slitherKillSound", e.target.checked ? "on" : "off"); } catch { /* ignore */ }
                  }} />
              </label>
              <a className="text-center text-sm font-bold text-white underline" href={isPortalBuild ? "privacy.html" : "/privacy.html"} target="_blank" rel="noreferrer">Privacy policy</a>
              <div>
                <div className="mb-1 flex justify-between text-sm font-bold text-white">
                  <span>🎵 Music</span><span>{musicVol}%</span>
                </div>
                <input
                  type="range" min={0} max={100} value={musicVol}
                  onChange={(e) => {
                    const v = Number(e.target.value); setMusicVol(v);
                    try { localStorage.setItem("slitherMusic", String(v)); } catch { /* ignore */ }
                  }}
                  className="w-full accent-yellow-400"
                />
              </div>
              <div>
                <div className="mb-1 text-sm font-bold text-white">🗺 Map</div>
                <div className="grid grid-cols-2 gap-2">
                  {MAPS.map((m) => (
                    <button
                      key={m.id}
                      onClick={() => {
                        setMapId(m.id);
                        try { localStorage.setItem("slitherMap", m.id); } catch { /* ignore */ }
                      }}
                      className={`rounded-lg px-3 py-2 text-xs font-bold transition ${
                        mapId === m.id ? "bg-yellow-400 text-green-900" : "bg-white/20 text-white hover:bg-white/30"
                      }`}
                    >
                      {m.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <button
              onClick={() => setShowSettings(false)}
              className="mt-6 w-full rounded-full bg-yellow-400 py-3 font-black text-green-900 shadow-[0_4px_0_#a16207] active:translate-y-0.5 active:shadow-[0_2px_0_#a16207]"
            >
              {started && !dead ? "▶ RESUME" : "DONE"}
            </button>
            {started && (
              <button
                onClick={exitToMenu}
                className="mt-2 w-full rounded-full bg-red-500 py-3 font-black text-white shadow-[0_4px_0_#7f1d1d] active:translate-y-0.5"
              >
                ✕ EXIT TO MENU
              </button>
            )}

          </div>
        </div>
      )}

      {/* Skins panel */}
      {showSkins && !started && (
        <div className="cosmetic-shop absolute inset-0 z-30 flex flex-col overflow-y-auto p-4">
          <div className="mb-4 grid grid-cols-4 gap-2">
            {([
              { icon: "🎨", label: "THEMES" as const },
              { icon: "🐍", label: "SKINS" as const },
              { icon: "✨", label: "EFFECTS" as const },
              { icon: "😊", label: "AVATARS" as const },
            ]).map((tab) => {
              const active = skinsTab === tab.label;
              return (
                <Button variant="ghost"
                  key={tab.label}
                  onClick={() => setSkinsTab(tab.label)}
                  className="cosmetic-tab" aria-pressed={active}
                >
                  <div className="text-2xl">{tab.icon}</div>
                  <div className="text-[12px] font-black text-white">{tab.label}</div>
                </Button>
              );
            })}
          </div>

          {purchase && (
            <div className="buy-overlay" role="dialog" aria-modal="true" aria-label={`Buy ${purchase.label}`} onClick={() => setPurchase(null)}>
              <div className="buy-card" onClick={(e) => e.stopPropagation()}>
                <div className="buy-preview">
                  <CosmeticPreview colors={purchase.colors} label={purchase.label} selected avatar={purchase.avatar ?? ""} effect={purchase.effect ?? "none"} />
                </div>
                <h3>{purchase.label}</h3>
                <p>Price {purchase.cost} 🪙 · You have {coins} 🪙</p>
                {coins < purchase.cost && <p className="buy-short">Need {purchase.cost - coins} more coins</p>}
                <div className="buy-actions">
                  <button type="button" onClick={() => setPurchase(null)}>Cancel</button>
                  <button type="button" className="buy-yes" disabled={coins < purchase.cost}
                    onClick={() => { purchase.buy(); setPurchase(null); }}>
                    Buy for {purchase.cost}
                  </button>
                </div>
              </div>
            </div>
          )}

          {hasAds() && (
            <button type="button" className="reward-button mb-2" onClick={() => void watchForCoins()}>
              {adNote || "🎬 Watch ad: +500 coins"}
            </button>
          )}
          {/* wallet */}
          <div className="mb-3 flex items-center justify-center gap-2 rounded-full bg-black/35 px-4 py-2 text-sm font-black text-yellow-300 ring-2 ring-white/20">
            🪙 {coins} COINS
            {shopMsg && <span className="ml-2 text-[11px] font-bold text-white/90">{shopMsg}</span>}
          </div>


          {skinsTab === "SKINS" && (
            <div className="cosmetic-section">
              <h2 className="mb-3 text-center text-lg font-black text-white drop-shadow">
                🌿 CHOOSE YOUR CREATURE 🌿
              </h2>
              <div className="space-y-2">
                {SKINS.map((s, idx) => {
                  const selected = skinId === s.id;
                  const unlocked = isOwned("skin", s.id, idx);
                  const tier = tierOf(idx, SKINS.length);
                  const cost = tier.price;
                  return (
                    <Button variant="ghost"
                      key={s.id}
                      onClick={() =>
                        tryUnlock("skin", s.id, idx, SKINS.length, () => {
                          setSkinId(s.id);
                          setThemeId("skin"); // an equipped theme would hide the skin's colours
                          try {
                            localStorage.setItem("slitherSkin", s.id);
                            localStorage.setItem("slitherTheme", "skin");
                          } catch { /* ignore */ }
                        }, { label: s.name, colors: s.colors })
                      }
                      className="cosmetic-skin-item" aria-pressed={selected}
                    >
                      <div className="cosmetic-skin-art">
                        <CosmeticPreview colors={s.colors} label={s.name} selected={selected} />
                        <span className="cosmetic-flag">{s.flag}</span>
                      </div>
                      <div className="flex flex-col items-end">
                        <span className="text-sm font-bold text-white">{s.name}</span>
                        <span className="text-[11px] font-black tracking-wider" style={{ color: tier.color }}>
                          {tier.label}
                        </span>
                      </div>
                      {unlocked ? (
                        <div
                          className={`flex h-6 w-6 items-center justify-center rounded-full border-2 ${
                            selected ? "border-yellow-200 bg-green-500" : "border-white/60 bg-transparent"
                          }`}
                        >
                          {selected && <span className="text-white">✓</span>}
                        </div>
                      ) : (
                        <span
                          className="rounded-full bg-black/40 px-2 py-1 text-[12px] font-black"
                          style={{ color: tier.color, boxShadow: `0 0 0 2px ${tier.ring}` }}
                        >
                          🔒 {cost}🪙
                        </span>
                      )}

                    </Button>
                  );
                })}

              </div>
            </div>
          )}

          {skinsTab === "AVATARS" && (
            <div className="cosmetic-section">
              <h2 className="mb-3 text-center text-lg font-black text-white drop-shadow">
                ✨ FLOATING AVATARS ✨
              </h2>
              <div className="cosmetic-charm-showcase">
                <CosmeticPreview colors={resolveColors(themeId, skinId)} label="Equipped avatar" selected avatar={AVATARS.find((a) => a.id === avatarId)?.emoji || ""} />
                <span>Equipped: <strong>{AVATARS.find((a) => a.id === avatarId)?.label ?? "None"}</strong>. It floats above your snake in every mode.</span>
              </div>
              <div className="cosmetic-avatar-grid">
                {AVATARS.map((a, idx) => {
                  const selected = avatarId === a.id;
                  const unlocked = isOwned("avatar", a.id, idx);
                  const tier = tierOf(idx, AVATARS.length, itemKey("avatar", a.id));
                  const cost = tier.price;
                  return (
                    <Button variant="ghost"
                      key={a.id}
                      onClick={() =>
                        tryUnlock("avatar", a.id, idx, AVATARS.length, () => {
                          setAvatarId(a.id);
                          try { localStorage.setItem("slitherAvatar", a.id); } catch { /* ignore */ }
                        }, { label: a.label, colors: resolveColors(themeId, skinId), avatar: a.emoji })
                      }
                      className="cosmetic-avatar-item"
                      aria-pressed={selected}
                      aria-label={`${a.label}, ${selected ? "selected" : unlocked ? "equip" : `${cost} coins`}`}
                      title={a.label}
                    >
                      <span className={unlocked ? "cosmetic-avatar-icon" : "cosmetic-avatar-icon opacity-70"}>
                        {a.emoji || <span className="text-[12px] font-black text-white">NONE</span>}
                      </span>
                      <span className="cosmetic-avatar-name">{a.label}</span>
                      {selected && <span className="cosmetic-avatar-badge">✓ EQUIPPED</span>}
                      {!unlocked && (
                        <span
                          className="rounded-full bg-black/70 px-1.5 text-[11px] font-black"
                          style={{ color: tier.color }}
                        >
                          {cost}🪙
                        </span>
                      )}

                    </Button>
                  );
                })}

              </div>
              <p className="mt-3 text-center text-[11px] font-bold text-white/80">
                Your avatar floats on a short thread attached to your snake’s head.
              </p>
            </div>
          )}

          {skinsTab === "THEMES" && (
            <div className="cosmetic-section">
              <h2 className="mb-3 text-center text-lg font-black text-white drop-shadow">
                🎨 CHOOSE YOUR THEME 🎨
              </h2>
              <div className="cosmetic-theme-grid">
                {THEMES.map((t, idx) => {
                  const selected = themeId === t.id;
                  const unlocked = isOwned("theme", t.id, idx);
                  const tier = tierOf(idx, THEMES.length);
                  const cost = tier.price;
                  return (
                    <Button variant="ghost"
                      key={t.id}
                      onClick={() =>
                        tryUnlock("theme", t.id, idx, THEMES.length, () => {
                          setThemeId(t.id);
                          try { localStorage.setItem("slitherTheme", t.id); } catch { /* ignore */ }
                        }, { label: t.name, colors: t.colors })
                      }
                      className="cosmetic-theme-item" aria-pressed={selected}
                    >
                      <CosmeticPreview colors={t.colors} label={t.name} selected={selected} />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-black text-white">{t.name}</div>
                        <div className="text-[11px] font-black tracking-wider" style={{ color: tier.color }}>
                          {tier.label}
                        </div>
                      </div>
                      {unlocked ? (
                        selected && <span className="ml-auto text-yellow-200">✓</span>
                      ) : (
                        <span
                          className="ml-auto rounded-full bg-black/40 px-1.5 py-0.5 text-[11px] font-black"
                          style={{ color: tier.color }}
                        >
                          🔒{cost}
                        </span>
                      )}

                    </Button>
                  );
                })}

              </div>
            </div>
          )}

          {skinsTab === "EFFECTS" && (
            <div className="cosmetic-section effects-section">
              <header className="effects-heading">
                <h2>⚡ VISUAL EFFECTS ⚡</h2>
                <span>{EFFECTS.length} EFFECTS · {EFFECTS.filter((e, idx) => isOwned("effect", e.id, idx)).length} OWNED</span>
              </header>
              <div className="effects-grid">
                {EFFECTS.map((e, idx) => {
                  const selected = effectId === e.id;
                  const unlocked = isOwned("effect", e.id, idx);
                  const tier = tierOf(idx, EFFECTS.length);
                  const cost = tier.price;
                  return (
                    <Button variant="ghost"
                      key={e.id}
                      onClick={() =>
                        tryUnlock("effect", e.id, idx, EFFECTS.length, () => {
                          setEffectId(e.id);
                          try { localStorage.setItem("slitherEffect", e.id); } catch { /* ignore */ }
                        }, { label: e.label, colors: resolveColors(themeId, skinId), effect: e.id })
                      }
                      className="effects-item"
                      aria-pressed={selected}
                      aria-label={`${e.label}, ${selected ? "selected" : unlocked ? "equip" : `${cost} coins`}`}
                      data-rarity={tier.label.toLowerCase()}
                    >
                      <div className="effects-preview-art">
                        <CosmeticPreview colors={resolveColors(themeId, skinId)} label={e.label} selected={selected} effect={e.id} />
                        <span aria-hidden="true">{e.icon}</span>
                      </div>
                      <span className="effects-rarity">{tier.label}</span>
                      <span className="effects-name">{e.label}</span>
                      <span className="effects-action" data-locked={!unlocked}>
                        {selected ? "✓ SELECTED" : unlocked ? "EQUIP" : `🪙 ${cost.toLocaleString()}`}
                      </span>
                    </Button>
                  );
                })}

              </div>
            </div>
          )}


          <Button variant="ghost"
            onClick={() => setShowSkins(false)}
            className="cosmetic-confirm"
          >
            ✓ CONFIRM
          </Button>
        </div>
      )}


      {/* Home screen */}
      {!started && !showSkins && !showCustom && (
        <main className="arena-home">
          <img
            className="arena-portrait-bg"
            src={portraitArena}
            alt=""
            width={1024}
            height={1792}
            aria-hidden="true"
          />
          <div className="arena-energy-rings" aria-hidden="true"><i /><i /><i /></div>
          <div className="arena-rise-particles" aria-hidden="true">
            <i /><i /><i /><i /><i /><i /><i /><i />
          </div>
          <div className="arena-light-sweep" aria-hidden="true" />
          <div className="arena-sparkles" aria-hidden="true"><i /><i /><i /><i /><i /></div>

          <section className="portrait-home-shell" aria-label="Snake Arena main menu">
            <header className="portrait-home-topbar">
              <button className="portrait-icon-action" onClick={() => setShowSettings(true)} aria-label="Settings">
                <span aria-hidden="true"><Settings /></span>
                <strong>SETTINGS</strong>
              </button>
              <button className="portrait-coin-action" onClick={() => { setSkinsTab("SKINS"); setShowSkins(true); }} aria-label={`Open shop. ${coins} coins`}>
                <span aria-hidden="true"><Coins /></span>
                <strong>{coins.toLocaleString()}<small>COINS</small></strong>
              </button>
            </header>

            <div className="portrait-logo-wrap">
              <div className="portrait-logo-glow">
                <img className="portrait-logo" src={portraitLogo} alt="Snake Arena" width={1200} height={608} />
              </div>
            </div>

            <nav className="portrait-play-stack" aria-label="Play modes">
              <Button className="portrait-play-button online" onClick={startOnline}>
                <span aria-hidden="true">🎮</span><strong>PLAY ONLINE</strong>
              </Button>
              <Button className="portrait-play-button offline" onClick={startGame}>
                <span aria-hidden="true">🎮</span><strong>{isPortalBuild ? "PLAY" : "PLAY OFFLINE"}</strong>
              </Button>
              <Button className="portrait-play-button custom" onClick={() => setShowCustom(true)}>
                <span aria-hidden="true">⚙</span><strong>CUSTOM MATCH</strong>
              </Button>
            </nav>

            <div className="portrait-side-actions">
              <button className="portrait-side-button shop" onClick={() => { setSkinsTab("SKINS"); setShowSkins(true); }}>
                <span aria-hidden="true">🛒</span><strong>SHOP</strong>
              </button>
              <button className="portrait-side-button stats" onClick={() => setShowStatsPanel(true)}>
                <span aria-hidden="true">▥</span><strong>STATS</strong>
              </button>
            </div>

            <footer className="portrait-player-area">
              <button className="portrait-best" onClick={() => setShowLeaderboard(true)} aria-label={`Best score ${stats.best}. Open leaderboard`}>
                BEST: {stats.best.toLocaleString()}
              </button>
            <LevelBar />
              <div className="portrait-profile">
                <button className="portrait-avatar" onClick={() => { setSkinsTab("AVATARS"); setShowSkins(true); }} aria-label="Choose avatar">
                  {AVATARS.find((a) => a.id === avatarId)?.emoji || "🐍"}
                </button>
                <label className="portrait-player-copy">
                  <span>PLAYER NAME</span>
                  <input
                    aria-label="Player name"
                    value={nickname}
                    placeholder="Player_0000"
                    maxLength={16}
                    onChange={(e) => {
                      setNickname(e.target.value);
                      try { localStorage.setItem("slitherNick", e.target.value); } catch { /* ignore */ }
                    }}
                  />
                </label>
                <button className="portrait-server" onClick={() => setShowServers(true)} aria-label={`Server ${server}`}>
                  <span>●</span>{server}
                </button>
              </div>
            </footer>
          </section>
          {/* Legacy artwork hit-map retained nowhere; all actions above are real controls. */}
          <div className="arena-reference-frame" aria-hidden="true">
            {/* Kept empty so older installed versions transition cleanly after an update. */}
          </div>
        </main>


      )}

      {/* Stats panel */}
      {showStatsPanel && !started && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/80 p-5 backdrop-blur">
          <div className="w-full max-w-sm rounded-2xl bg-[#141034] p-5 ring-1 ring-white/15">
            <h2 className="text-center text-xl font-black tracking-wide text-white">YOUR STATS</h2>
            <div className="mt-4 grid grid-cols-2 gap-2 text-center">
              {[
                { l: "Best Score", v: stats.best, c: "text-yellow-300" },
                { l: "Longest", v: stats.longest, c: "text-pink-300" },
                { l: "Most Kills", v: stats.mostKills, c: "text-red-300" },
                { l: "Games", v: stats.games, c: "text-cyan-300" },
              ].map((s) => (
                <div key={s.l} className="rounded-xl bg-white/5 px-3 py-2 ring-1 ring-white/10">
                  <div className="text-[11px] uppercase text-white/90">{s.l}</div>
                  <div className={`text-lg font-black ${s.c}`}>{s.v}</div>
                </div>
              ))}
            </div>
            <button
              onClick={() => setShowStatsPanel(false)}
              className="mt-4 w-full rounded-xl bg-violet-600 py-2.5 font-black text-white ring-1 ring-white/20 active:translate-y-0.5"
            >
              CLOSE
            </button>
          </div>
        </div>
      )}

      {/* Leaderboard page */}
      {showLeaderboard && !started && (
        <div className="absolute inset-0 z-40 flex flex-col overflow-y-auto bg-[#0b0824] p-4">
          <div className="mx-auto w-full max-w-md">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setShowLeaderboard(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-lg ring-1 ring-white/20"
              >
                ←
              </button>
              <h2 className="flex-1 text-center text-xl font-black tracking-widest text-white">LEADERBOARD</h2>
              <div className="h-9 w-9" />
            </div>

            <div className="mt-4 text-center text-sm font-bold text-white">
              All-time best scores · Your best on this device: <span className="text-yellow-300">{Math.floor(stats.best).toLocaleString()}</span>
            </div>

            <div className="mt-3 rounded-2xl bg-white/5 p-2 ring-1 ring-white/10">
              <div className="flex px-2 pb-1 text-[11px] font-black tracking-widest text-white/90">
                <span className="w-10">RANK</span>
                <span className="flex-1">PLAYER</span>
                <span>SCORE</span>
              </div>
              {(() => {
                const rows = topPlayers.slice(0, 10);
                if (!rows.length && rankingsLoading) return <SkeletonRows rows={6} label="Loading rankings" />;
                if (!rows.length) return <div className="px-2 py-4 text-center text-sm font-bold text-white">No ranked scores to show yet.</div>;
                return rows.map((p, i) => {
                  const you = p.name === myRanked?.name && p.score === myRanked.best;
                  return (
                    <div
                      key={`${p.name}-${i}`}
                      className={`flex items-center gap-2 rounded-xl px-2 py-2 ${
                        you ? "bg-emerald-500/15 ring-1 ring-emerald-400/40" : i % 2 ? "bg-white/[0.03]" : ""
                      }`}
                    >
                      <span className="w-10 text-center text-sm font-black text-white/90">
                        {i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : i + 1}
                      </span>
                      <span
                        className="flex h-8 w-8 items-center justify-center rounded-full text-sm ring-2 ring-white/15"
                        style={{ background: p.color }}
                      >
                        {p.flag}
                      </span>
                      <span className={`flex-1 truncate text-sm font-bold ${you ? "text-emerald-300" : "text-white"}`}>
                        Lv. {p.level} {p.name}
                      </span>
                      <span className={`tabular-nums text-sm font-black ${you ? "text-yellow-300" : "text-white/80"}`}>
                        {p.score.toLocaleString()}
                      </span>
                    </div>
                  );
                });
              })()}
            </div>

            <div className="mt-3 flex items-center gap-3 rounded-2xl bg-violet-600/25 px-3 py-3 ring-1 ring-violet-400/40">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-500 text-lg">
                {AVATARS.find((a) => a.id === avatarId)?.emoji || "🐍"}
              </span>
              <span className="flex-1 text-sm font-black text-white">{nickname || "You"}</span>
              <span className="text-sm font-black tabular-nums text-yellow-300">{stats.best.toLocaleString()}</span>
            </div>
          </div>
        </div>
      )}


      <LevelUp />
      {showCustom && (
        <CustomRoom
          nickname={nickname}
          color={resolveColors(themeId, skinId)[0]}
          glow={resolveColors(themeId, skinId)[1]}
          avatar={AVATARS.find((a) => a.id === avatarId)?.emoji || ""}
          effectId={effectId}
          level={playerLevel}
          flag={SKINS.find((s) => s.id === skinId)?.flag ?? ""}
          soundVol={soundVol}
          musicVol={musicVol}
          inviteCode={inviteCode}
          onExit={() => {
            setInviteCode("");
            setShowCustom(false);
          }}
        />
      )}

      {showOnline && (
        <LiveArena
          nickname={nickname}
          profileKey={playerKeyRef.current}
          color={resolveColors(themeId, skinId)[0]}
          glow={resolveColors(themeId, skinId)[1]}
          level={playerLevel}
          flag={SKINS.find((s) => s.id === skinId)?.flag ?? ""}
          avatar={AVATARS.find((a) => a.id === avatarId)?.emoji || ""}
          effectId={effectId}
          soundVol={soundVol}
          onExit={() => setShowOnline(false)}
          onPractice={startGame}
        />
      )}


      {dead && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/85 p-4 backdrop-blur">
          <div
            className="max-h-full w-full max-w-sm overflow-y-auto overscroll-contain rounded-3xl p-5 ring-1 ring-white/12"
            style={{ background: "radial-gradient(120% 100% at 50% 0%, #2a1030 0%, #120b26 60%, #0a0719 100%)" }}
          >
            <h2
              className="text-center text-3xl font-black tracking-wide sm:text-4xl"
              style={{ color: "#f43f5e", textShadow: "0 0 22px rgba(244,63,94,0.55)" }}
            >
              GAME OVER
            </h2>

            <div className="mt-3 text-center">
              <div className="text-[12px] font-black tracking-widest text-white/90">SCORE</div>
              <div className="text-4xl font-black tabular-nums text-white">{score.toLocaleString()}</div>
              <div className="mt-1 text-[12px] font-black tracking-widest text-yellow-300/90">BEST SCORE</div>
              <div className="text-lg font-black tabular-nums text-yellow-300">{stats.best.toLocaleString()}</div>
            </div>

            <div className="mx-auto mt-3 flex w-fit items-center gap-2 rounded-full bg-yellow-400/10 px-4 py-1.5 ring-1 ring-yellow-300/40">
              <span className="text-lg">🪙</span>
              <span className="text-lg font-black text-yellow-300">+{lastPayout}</span>
              <span className="text-[12px] font-black tracking-wide text-yellow-200">5× SCORE BONUS</span>
            </div>
            {reviveOffer && (
              <button type="button" className="reward-button revive" onClick={() => void watchToResume()}>
                🎬 Watch ad to resume where you died
              </button>
            )}
            {hasAds() && (
              <button type="button" className="reward-button" onClick={() => void watchForCoins()}>
                {adNote || "🎬 Watch ad: +500 coins"}
              </button>
            )}

            <div className="mt-4 divide-y divide-white/10 rounded-2xl bg-white/5 px-3 ring-1 ring-white/10">
              {[
                ["Time Survived", `${String(Math.floor(matchTime / 60)).padStart(2, "0")}:${String(matchTime % 60).padStart(2, "0")}`],
                ["Length", String(score)],
                ["Snakes Killed", String(defeats)],
                ["Coin Balance", String(coins)],
              ].map(([l, v]) => (
                <div key={l} className="flex items-center justify-between py-2 text-sm">
                  <span className="text-white/65">{l}</span>
                  <span className="font-black tabular-nums text-white">{v}</span>
                </div>
              ))}
            </div>

            <button
              onClick={() => void afterAd(restart)}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-amber-400 to-orange-500 py-2.5 font-black text-white ring-1 ring-amber-200/50 active:translate-y-0.5"
            >
              🔄 PLAY AGAIN
            </button>
            <button
              onClick={() => void afterAd(() => { settleHeld(); setDead(false); setStarted(false); })}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-sky-500 to-blue-700 py-2.5 font-black text-white ring-1 ring-sky-200/40 active:translate-y-0.5"
            >
              🏠 HOME
            </button>
            <button
              onClick={() => { settleHeld(); setDead(false); setStarted(false); setShowLeaderboard(true); }}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-white/8 py-2.5 font-black text-white/85 ring-1 ring-white/15 active:translate-y-0.5"
            >
              🏆 LEADERBOARD
            </button>
          </div>
        </div>
      )}

    </div>
  );
}

