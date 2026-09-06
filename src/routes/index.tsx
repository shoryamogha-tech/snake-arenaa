import CustomRoom from "@/components/CustomRoom";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { playSfx as playLibSfx, duckFor, type SfxKind } from "@/lib/sfx";
import {
  COINS_PER_KILL,
  COIN_EVENT,
  RARITY,
  addCoins,
  itemKey,
  matchPayout,
  priceFor,
  rarityFor,
  readCoins,
  readOwned,
  writeOwned,
} from "@/lib/economy";


export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Snake Arena — Online Snake Battle Game" },
      {
        name: "description",
        content:
          "Grow your snake, collect orbs, and outplay rivals in a fast circular arena. Custom private rooms, flag skins, avatars, effects and a coin shop.",
      },
      { property: "og:title", content: "Snake Arena — Online Snake Battle Game" },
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
  ai?: { changeIn: number; boostCd: number };
  powers: Partial<Record<PowerType, number>>; // ms remaining
  flag?: string;
  name?: string;
  avatar?: string;
};
type Food = { x: number; y: number; r: number; color: string; value: number };
type PowerUp = { x: number; y: number; type: PowerType };
type Obstacle = { x: number; y: number; r: number };

// +50% pro: faster base speed and sharper turn radius across the board
const BASE_SPEED = 3.0;
const BOOST_SPEED = 5.6;
const TURN_RATE = 0.12;
const SEG_SPACING = 6;
const START_LEN = 30;
const POWER_DURATION = 8000;

// Realistic-looking player names from around the world
const WORLD_PLAYERS: { name: string; flag: string }[] = [
  { name: "Aarav", flag: "🇮🇳" }, { name: "Rohan", flag: "🇮🇳" }, { name: "Priya", flag: "🇮🇳" },
  { name: "Yuki", flag: "🇯🇵" }, { name: "Hiroshi", flag: "🇯🇵" }, { name: "Sakura", flag: "🇯🇵" },
  { name: "Wei", flag: "🇨🇳" }, { name: "Ming", flag: "🇨🇳" }, { name: "LiJun", flag: "🇨🇳" },
  { name: "Jinsoo", flag: "🇰🇷" }, { name: "Minji", flag: "🇰🇷" },
  { name: "Emma", flag: "🇺🇸" }, { name: "Liam", flag: "🇺🇸" }, { name: "Noah", flag: "🇺🇸" },
  { name: "Oliver", flag: "🇬🇧" }, { name: "Ava", flag: "🇬🇧" },
  { name: "Sophie", flag: "🇫🇷" }, { name: "Louis", flag: "🇫🇷" },
  { name: "Lars", flag: "🇩🇪" }, { name: "Anna", flag: "🇩🇪" }, { name: "Felix", flag: "🇩🇪" },
  { name: "Mateo", flag: "🇦🇷" }, { name: "Lucia", flag: "🇦🇷" },
  { name: "Lucas", flag: "🇧🇷" }, { name: "Isabela", flag: "🇧🇷" }, { name: "Diego", flag: "🇧🇷" },
  { name: "Chloe", flag: "🇨🇦" }, { name: "Ethan", flag: "🇨🇦" },
  { name: "Jack", flag: "🇦🇺" }, { name: "Mia", flag: "🇦🇺" },
  { name: "Igor", flag: "🇷🇺" }, { name: "Nikolai", flag: "🇷🇺" }, { name: "Katya", flag: "🇷🇺" },
  { name: "Ahmed", flag: "🇪🇬" }, { name: "Layla", flag: "🇪🇬" },
  { name: "Fatima", flag: "🇦🇪" }, { name: "Omar", flag: "🇦🇪" },
  { name: "Elif", flag: "🇹🇷" }, { name: "Mert", flag: "🇹🇷" },
  { name: "Carlos", flag: "🇪🇸" }, { name: "Sofia", flag: "🇪🇸" },
  { name: "Giulia", flag: "🇮🇹" }, { name: "Marco", flag: "🇮🇹" },
  { name: "Kwame", flag: "🇳🇬" }, { name: "Chidi", flag: "🇳🇬" },
  { name: "Zara", flag: "🇵🇰" }, { name: "Bilal", flag: "🇵🇰" },
  { name: "Thabo", flag: "🇿🇦" }, { name: "Nadia", flag: "🇿🇦" },
  { name: "Mateus", flag: "🇵🇹" }, { name: "Beatriz", flag: "🇵🇹" },
  { name: "Sven", flag: "🇸🇪" }, { name: "Freya", flag: "🇸🇪" },
  { name: "Aiden", flag: "🇮🇪" }, { name: "Saoirse", flag: "🇮🇪" },
];
function pickPlayer() {
  return WORLD_PLAYERS[Math.floor(Math.random() * WORLD_PLAYERS.length)];
}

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


// Popular emoji avatars (worn on the snake's face). Includes skulls & popular faces.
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
  { id: "goblin", emoji: "👺", label: "Goblin" },
  { id: "imp", emoji: "😈", label: "Imp" },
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
type Particle = {
  x: number; y: number; vx: number; vy: number;
  life: number; maxLife: number; size: number; color: string;
  shape?: "circle" | "star" | "spark";
};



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

function makeSnake(mapSize: number, isPlayer: boolean, colors?: [string, string], flag?: string): Snake {
  const [c, g] = colors ?? COLORS[Math.floor(Math.random() * COLORS.length)];
  const x = rand(400, mapSize - 400);
  const y = rand(400, mapSize - 400);
  const segs: Vec[] = [];
  for (let i = 0; i < START_LEN; i++) segs.push({ x: x - i * SEG_SPACING, y });
  const enemyId = !isPlayer ? pickPlayer() : null;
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
    ai: isPlayer ? undefined : { changeIn: 0, boostCd: 0 },
    powers: {},
    flag: isPlayer ? flag : enemyId!.flag,
    name: isPlayer ? undefined : enemyId!.name,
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
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [score, setScore] = useState(0);
  const [dead, setDead] = useState(false);
  const [started, setStarted] = useState(false);
  const [showSkins, setShowSkins] = useState(false);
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
  const [nowTick, setTick] = useState(0);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [lbTab, setLbTab] = useState<"GLOBAL" | "WEEKLY" | "FRIENDS">("GLOBAL");
  const [showStatsPanel, setShowStatsPanel] = useState(false);
  const matchStartRef = useRef(0);
  const [matchTime, setMatchTime] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);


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

  // UI click feedback: any button anywhere in the app gets a soft tick
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest) return;
      const el = target.closest("button, [role='button'], a[href]") as HTMLElement | null;
      if (!el || (el as HTMLButtonElement).disabled) return;
      playSfxRef.current("click");
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, []);



  // live-feeling scoreboard populated with real-sounding world player names
  type TopPlayer = { name: string; flag: string; color: string; score: number };
  const [topPlayers, setTopPlayers] = useState<TopPlayer[]>(() => {
    const pool = [...WORLD_PLAYERS].sort(() => Math.random() - 0.5).slice(0, 10);
    return pool.map((p, i) => ({
      name: p.name,
      flag: p.flag,
      color: TOP_PLAYER_COLORS[i % TOP_PLAYER_COLORS.length],
      score: Math.round(28000 - i * 1900 + Math.random() * 500),
    }));
  });
  const [joinFeed, setJoinFeed] = useState<{ id: number; text: string }[]>([]);
  useEffect(() => {
    if (!started || dead) return;
    const t = setInterval(() => {
      setTopPlayers((prev) => {
        const next = prev.map((p) => ({ ...p, score: p.score + Math.floor(Math.random() * 60) }));
        // occasionally a new player joins the top ranks (persistent world feel)
        if (Math.random() < 0.18) {
          const np = pickPlayer();
          const nId = Date.now();
          setJoinFeed((f) => [{ id: nId, text: `${np.flag} ${np.name} joined` }, ...f].slice(0, 3));
          setTimeout(() => setJoinFeed((f) => f.filter((x) => x.id !== nId)), 3500);
          next[next.length - 1] = {
            name: np.name, flag: np.flag,
            color: TOP_PLAYER_COLORS[Math.floor(Math.random() * TOP_PLAYER_COLORS.length)],
            score: Math.round(1000 + Math.random() * 3000),
          };
        }
        return next.sort((a, b) => b.score - a.score);
      });
    }, 1500);
    return () => clearInterval(t);
  }, [started, dead]);

  const stateRef = useRef<{
    player: Snake;
    enemies: Snake[];
    food: Food[];
    powerups: PowerUp[];
    obstacles: Obstacle[];
    mapSize: number;
    mouse: Vec;
    steer: Vec | null;
    boost: boolean;
    cam: Vec;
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

    const map = MAPS.find((m) => m.id === mapId) ?? MAPS[0];
    const skin = SKINS.find((s) => s.id === skinId) ?? SKINS[0];
    const mapSize = map.size;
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
    const enemyCount = mapSize < 3500 ? 12 : mapSize < 5500 ? 24 : 40;
    for (let i = 0; i < enemyCount; i++) {
      const e = makeSnake(mapSize, false, pickRandomColors());
      const sp = randInArena(200);
      for (let k = 0; k < e.segments.length; k++) e.segments[k] = { x: sp.x - k * SEG_SPACING, y: sp.y };
      enemies.push(e);
    }


    const food: Food[] = [];
    // circle area is ~pi/4 of square, so reduce food count proportionally
    const foodCount = Math.round(((Math.PI * arenaR * arenaR)) / 32000);
    const makeFood = (): Food => {
      const p = randInArena(20);
      const roll = Math.random();
      if (roll < 0.08) {
        return { x: p.x, y: p.y, r: rand(9, 12), color: "#fde047", value: 8 };
      }
      if (roll < 0.28) {
        return { x: p.x, y: p.y, r: rand(6, 8), color: COLORS[Math.floor(Math.random() * COLORS.length)][0], value: 3 };
      }
      return { x: p.x, y: p.y, r: rand(3, 5), color: COLORS[Math.floor(Math.random() * COLORS.length)][0], value: 1 };
    };
    for (let i = 0; i < foodCount; i++) food.push(makeFood());
    const powerups: PowerUp[] = [];
    const spawnPower = () => {
      const types: PowerType[] = ["speed", "magnet", "shield"];
      const p = randInArena(100);
      powerups.push({ x: p.x, y: p.y, type: types[Math.floor(Math.random() * types.length)] });
    };
    for (let i = 0; i < 6; i++) spawnPower();


    // ---- Effect particle system (high-graphics trails/auras) ----
    const particles: Particle[] = [];
    const MAX_PARTICLES = 260;
    const RAINBOW = ["#ef4444","#f97316","#fde047","#22c55e","#06b6d4","#6366f1","#a855f7"];
    const emitEffect = (s: Snake, dt: number) => {
      if (!s.alive || effectId === "none") return;
      if (particles.length > MAX_PARTICLES) return;
      const h = s.segments[0];
      const tail = s.segments[s.segments.length - 1];
      const boostMul = s.boosting ? 1.4 : 1;
      // clamp dt so a long frame doesn't spawn a burst that snowballs the slowdown
      const step = Math.min(dt, 40);
      const count = Math.max(1, Math.round((step / 32) * boostMul));
      for (let i = 0; i < count; i++) {
        const seg = Math.random() < 0.35 ? tail : s.segments[Math.min(s.segments.length - 1, Math.floor(Math.random() * s.segments.length))];
        const ang = Math.random() * Math.PI * 2;
        const sp = 0.4 + Math.random() * 1.6;
        let color = s.glow, size = 2 + Math.random() * 2, life = 500 + Math.random() * 400, shape: Particle["shape"] = "circle";
        if (effectId === "fire") { color = ["#fde047","#f97316","#dc2626","#7f1d1d"][Math.floor(Math.random()*4)]; size = 3 + Math.random()*3; life = 400+Math.random()*300; }
        else if (effectId === "electric") { color = Math.random()<0.5?"#67e8f9":"#e0f2fe"; size = 1 + Math.random()*2; life = 200+Math.random()*200; shape = "spark"; }
        else if (effectId === "rainbow") { color = RAINBOW[Math.floor(Math.random()*RAINBOW.length)]; size = 3+Math.random()*2; life = 700+Math.random()*400; }
        else if (effectId === "toxic") { color = ["#84cc16","#22c55e","#a3e635"][Math.floor(Math.random()*3)]; size = 3+Math.random()*3; life = 900+Math.random()*400; }
        else if (effectId === "frost") { color = ["#e0f2fe","#67e8f9","#bae6fd"][Math.floor(Math.random()*3)]; size = 2+Math.random()*2; life = 700+Math.random()*400; shape = "star"; }
        else if (effectId === "shadow") { color = ["#111827","#1f2937","#4c1d95"][Math.floor(Math.random()*3)]; size = 4+Math.random()*4; life = 900+Math.random()*400; }
        else if (effectId === "cosmic") { color = ["#a855f7","#22d3ee","#f472b6","#fde047"][Math.floor(Math.random()*4)]; size = 2+Math.random()*2; life = 900+Math.random()*500; shape = "star"; }
        else if (effectId === "sparkle") { color = ["#fde047","#ffffff","#fef3c7"][Math.floor(Math.random()*3)]; size = 2+Math.random()*2; life = 600+Math.random()*300; shape = "star"; }
        else if (effectId === "bloodmoon") { color = ["#dc2626","#991b1b","#7f1d1d","#450a0a"][Math.floor(Math.random()*4)]; size = 3+Math.random()*3; life = 800+Math.random()*400; }
        particles.push({
          x: seg.x + Math.cos(ang)*4, y: seg.y + Math.sin(ang)*4,
          vx: Math.cos(ang)*sp - (effectId === "shadow" ? 0 : Math.cos(s.angle)*0.5),
          vy: Math.sin(ang)*sp - (effectId === "shadow" ? 0 : Math.sin(s.angle)*0.5),
          life, maxLife: life, size, color, shape,
        });
        if (particles.length > MAX_PARTICLES) break;
      }
      // Aura ring around head for certain effects (thinned to 1 particle)
      if ((effectId === "fire" || effectId === "electric" || effectId === "cosmic" || effectId === "bloodmoon") && particles.length < MAX_PARTICLES) {
        const a = Math.random() * Math.PI * 2;
        const r = s.size * (1.2 + Math.random() * 0.8);
        particles.push({
          x: h.x + Math.cos(a)*r, y: h.y + Math.sin(a)*r,
          vx: Math.cos(a)*0.3, vy: Math.sin(a)*0.3,
          life: 300, maxLife: 300, size: 2 + Math.random()*2,
          color: s.glow, shape: "circle",
        });
      }
    };

    const updateAndDrawParticles = (dt: number, cam: Vec) => {
      const offX = canvas.width / 2 - cam.x;
      const offY = canvas.height / 2 - cam.y;
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life -= dt;
        if (p.life <= 0) { particles.splice(i, 1); continue; }
        p.x += p.vx * (dt / 16);
        p.y += p.vy * (dt / 16);
        p.vx *= 0.96; p.vy *= 0.96;
        const alpha = Math.max(0, p.life / p.maxLife);
        const px = p.x + offX, py = p.y + offY;
        if (px < -20 || py < -20 || px > canvas.width + 20 || py > canvas.height + 20) continue;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;

        if (p.shape === "star") {
          ctx.beginPath();
          for (let k = 0; k < 5; k++) {
            const a = (k / 5) * Math.PI * 2 - Math.PI/2;
            const r = k % 2 === 0 ? p.size * 1.6 : p.size * 0.7;
            const x = px + Math.cos(a) * r; const y = py + Math.sin(a) * r;
            if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.closePath(); ctx.fill();
        } else if (p.shape === "spark") {
          ctx.strokeStyle = p.color; ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(px - p.vx*2, py - p.vy*2);
          ctx.lineTo(px + p.vx*2, py + p.vy*2);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(px, py, p.size * alpha, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1; ctx.shadowBlur = 0;
    };


    stateRef.current = {
      player,
      enemies,
      food,
      powerups,
      obstacles,
      mapSize,
      mouse: { x: 0, y: 0 },
      steer: null,
      boost: false,
      cam: { x: player.segments[0].x, y: player.segments[0].y },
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
      // decrement power timers
      for (const k of Object.keys(s.powers) as PowerType[]) {
        s.powers[k] = (s.powers[k] ?? 0) - dt;
        if ((s.powers[k] ?? 0) <= 0) delete s.powers[k];
      }

      let d = s.targetAngle - s.angle;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      // Bots are 60% noobier: slower turning + slower speed
      const turn = s.isPlayer ? TURN_RATE : TURN_RATE * 0.4;
      s.angle += Math.max(-turn, Math.min(turn, d));

      const speedMult = s.powers.speed ? 1.35 : 1;
      const botSlow = s.isPlayer ? 1 : 0.72;
      s.speed = (s.boosting && s.length > START_LEN ? BOOST_SPEED : BASE_SPEED) * speedMult * botSlow;



      const head = s.segments[0];
      const nx = head.x + Math.cos(s.angle) * s.speed;
      const ny = head.y + Math.sin(s.angle) * s.speed;
      s.segments.unshift({ x: nx, y: ny });
      while (s.segments.length > s.length) s.segments.pop();

      if (s.boosting && s.length > START_LEN) {
        if (Math.random() < 0.08) {
          s.length -= 1;
          const tail = s.segments[s.segments.length - 1];
          food.push({ x: tail.x, y: tail.y, r: 5, color: s.color, value: 2 });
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
      s.ai.changeIn -= 1;
      s.ai.boostCd -= dt;
      const head = s.segments[0];

      // 1. Threat avoidance: noob bots barely notice threats
      let avoidX = 0, avoidY = 0, danger = 0;
      const senseR = 90 + s.size * 2; // was 180 + size*4
      for (const other of [player, ...enemies]) {
        if (other === s || !other.alive) continue;
        for (let i = 0; i < other.segments.length; i += 6) {
          const seg = other.segments[i];
          const dx = head.x - seg.x;
          const dy = head.y - seg.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < senseR * senseR && d2 > 1) {
            const w = 1 / d2;
            avoidX += dx * w;
            avoidY += dy * w;
            danger += w;
          }
        }
      }

      // 2. Food: shorter sight, occasionally miss
      let best: Food | null = null;
      let bestScore = 0;
      for (const f of food) {
        const dx = f.x - head.x;
        const dy = f.y - head.y;
        const d = dx * dx + dy * dy;
        if (d > 260 * 260) continue;
        const score = f.value / (d + 100);
        if (score > bestScore) { bestScore = score; best = f; }
      }

      if (danger > 0.0006) {
        // add wobble so avoidance is imprecise
        s.targetAngle = Math.atan2(avoidY, avoidX) + rand(-0.4, 0.4);
        // rarely boost
        if (s.length > START_LEN + 25 && s.ai.boostCd <= 0 && Math.random() < 0.15) {
          s.boosting = true;
          s.ai.boostCd = 2500;
        }
      } else if (best && Math.random() > 0.25) {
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
        if (d > arenaR - 200) {
          s.targetAngle = Math.atan2(-dy, -dx);
        }
      }

      if (s.boosting && s.length <= START_LEN + 5) s.boosting = false;
    };



    const eatCheck = (s: Snake) => {
      if (!s.alive) return;
      const head = s.segments[0];
      const magnetR = s.powers.magnet ? 140 : 0;
      const range = s.size + 12;
      for (let i = food.length - 1; i >= 0; i--) {
        const f = food[i];
        const dx = f.x - head.x;
        const dy = f.y - head.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < range * range) {
          s.length += f.value;
          s.size = Math.min(22, 8 + s.length / 40);
          if (s.isPlayer) playSfxRef.current(f.value >= 8 ? "bigEat" : "eat");
          food.splice(i, 1);
        } else if (magnetR && d2 < magnetR * magnetR) {
          const d = Math.sqrt(d2) || 1;
          f.x -= (dx / d) * 6;
          f.y -= (dy / d) * 6;
        }
      }
      // powerups
      for (let i = powerups.length - 1; i >= 0; i--) {
        const p = powerups[i];
        const dx = p.x - head.x;
        const dy = p.y - head.y;
        if (dx * dx + dy * dy < (s.size + 14) * (s.size + 14)) {
          s.powers[p.type] = POWER_DURATION;
          powerups.splice(i, 1);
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
          if (!s.alive) break;
        }
      }
    };

    const drawGrid = (cam: Vec) => {
      const step = 64;
      const ox = -(((cam.x - canvas.width / 2) % (step * 2)) + step * 2);
      const oy = -(((cam.y - canvas.height / 2) % (step * 2)) + step * 2);
      for (let y = oy; y < canvas.height + step * 2; y += step) {
        for (let x = ox; x < canvas.width + step * 2; x += step) {
          const gx = Math.round((x - ox) / step);
          const gy = Math.round((y - oy) / step);
          ctx.fillStyle = (gx + gy) % 2 === 0 ? "#57ae4e" : "#4fa347";
          ctx.fillRect(x, y, step, step);
        }
      }
    };

    const drawSnake = (s: Snake, cam: Vec) => {
      if (!s.alive) return;
      const offX = canvas.width / 2 - cam.x;
      const offY = canvas.height / 2 - cam.y;

      if (s.powers.shield) {
        const h = s.segments[0];
        ctx.strokeStyle = "rgba(56,189,248,0.7)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(h.x + offX, h.y + offY, s.size + 10, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.shadowBlur = s.boosting || s.powers.speed ? 30 : 14;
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

      const head = s.segments[0];
      const hx = head.x + offX;
      const hy = head.y + offY;

      // name tag above head (flag + name)
      if (s.name) {
        const label = `${s.flag ?? ""} ${s.name}`.trim();
        ctx.font = "bold 12px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const w = ctx.measureText(label).width + 12;
        const ly = hy - s.size - 14;
        ctx.fillStyle = "rgba(0,0,0,0.45)";
        ctx.beginPath();
        (ctx as CanvasRenderingContext2D).roundRect?.(hx - w / 2, ly - 9, w, 18, 9);
        ctx.fill();
        ctx.fillStyle = s.isPlayer ? "#fde047" : "#ffffff";
        ctx.fillText(label, hx, ly);
      }

      // flag keychain on tail
      if (s.flag && s.segments.length > 4) {
        const tail = s.segments[s.segments.length - 1];
        ctx.font = `${Math.round(s.size * 1.8)}px sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(s.flag, tail.x + offX, tail.y + offY);
      }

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

      // avatar emoji worn on the snake's face
      if (s.avatar) {
        ctx.font = `${Math.round(s.size * 2.1)}px sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(s.avatar, hx + Math.cos(s.angle) * s.size * 0.2, hy + Math.sin(s.angle) * s.size * 0.2);
      }
    };

    let last = performance.now();
    let uiTick = 0;
    const loop = (t: number) => {
      const dt = Math.min(32, t - last);
      last = t;
      const st = stateRef.current!;

      // player target angle
      if (st.steer) {
        st.player.targetAngle = Math.atan2(st.steer.y, st.steer.x);
      } else {
        const dx = st.mouse.x - canvas.width / 2;
        const dy = st.mouse.y - canvas.height / 2;
        if (dx !== 0 || dy !== 0) st.player.targetAngle = Math.atan2(dy, dx);
      }
      st.player.boosting = st.boost;

      for (const e of st.enemies) aiSteer(e, dt);
      updateSnake(st.player, dt);
      for (const e of st.enemies) updateSnake(e, dt);

      eatCheck(st.player);
      for (const e of st.enemies) eatCheck(e);
      collisionCheck();

      for (let i = 0; i < st.enemies.length; i++) {
        if (!st.enemies[i].alive) {
          const e = makeSnake(mapSize, false);
          const sp = randInArena(200);
          for (let k = 0; k < e.segments.length; k++) e.segments[k] = { x: sp.x - k * SEG_SPACING, y: sp.y };
          st.enemies[i] = e;
        }
      }
      while (food.length < foodCount) food.push(makeFood());
      while (powerups.length < 6) spawnPower();

      const head = st.player.segments[0];
      st.cam.x += (head.x - st.cam.x) * 0.15;
      st.cam.y += (head.y - st.cam.y) * 0.15;

      // Red danger zone OUTSIDE the circular arena
      ctx.fillStyle = "#7f1d1d";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const offX = canvas.width / 2 - st.cam.x;
      const offY = canvas.height / 2 - st.cam.y;
      const ccx = cxWorld + offX;
      const ccy = cyWorld + offY;
      // clip playfield fill inside circular arena
      ctx.save();
      ctx.beginPath();
      ctx.arc(ccx, ccy, arenaR, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "#4fa347";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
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
        if (ox < -100 || oy < -100 || ox > canvas.width + 100 || oy > canvas.height + 100) continue;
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
      // powerups
      for (const p of powerups) {
        const px = p.x + offX;
        const py = p.y + offY;
        if (px < -40 || py < -40 || px > canvas.width + 40 || py > canvas.height + 40) continue;
        ctx.shadowBlur = 20;
        ctx.shadowColor = POWER_COLORS[p.type];
        ctx.fillStyle = POWER_COLORS[p.type];
        ctx.beginPath();
        ctx.arc(px, py, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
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

      for (const e of st.enemies) drawSnake(e, st.cam);
      drawSnake(st.player, st.cam);

      // ---- Circular Minimap (bottom-left, aesthetic) ----
      // scales off the smaller viewport edge so phones keep it compact
      const mmSize = Math.min(
        180,
        Math.max(84, Math.min(canvas.width, canvas.height) * 0.22),
      );
      const mmPad = canvas.width < 640 ? 10 : 16;
      const mmCx = mmPad + mmSize / 2;
      const mmCy = canvas.height - mmPad - mmSize / 2;
      const mmR = mmSize / 2;
      const scale = mmSize / mapSize;

      ctx.save();
      // soft outer shadow
      ctx.beginPath();
      ctx.arc(mmCx, mmCy, mmR + 4, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0,0,0,0.28)";
      ctx.fill();

      // clip to circle
      ctx.beginPath();
      ctx.arc(mmCx, mmCy, mmR, 0, Math.PI * 2);
      ctx.clip();

      // translucent background
      ctx.fillStyle = "rgba(10,25,15,0.42)";
      ctx.fillRect(mmCx - mmR, mmCy - mmR, mmSize, mmSize);

      const mmX = mmCx - mmR;
      const mmY = mmCy - mmR;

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
          ctx.fillStyle = `rgba(${r},${g},60,${0.18 + t * 0.55})`;
          ctx.fillRect(mmX + gx * cellW, mmY + gy * cellW, cellW + 0.5, cellW + 0.5);
        }
      }

      // obstacles
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      for (const o of obstacles) {
        ctx.fillRect(mmX + o.x * scale - 1, mmY + o.y * scale - 1, 2, 2);
      }
      // enemies
      for (const e of st.enemies) {
        if (!e.alive) continue;
        const h = e.segments[0];
        ctx.fillStyle = e.color;
        ctx.beginPath();
        ctx.arc(mmX + h.x * scale, mmY + h.y * scale, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      // viewport rect
      const vw = canvas.width * scale;
      const vh = canvas.height * scale;
      ctx.strokeStyle = "rgba(255,255,255,0.3)";
      ctx.lineWidth = 1;
      ctx.strokeRect(
        mmX + (st.cam.x - canvas.width / 2) * scale,
        mmY + (st.cam.y - canvas.height / 2) * scale,
        vw,
        vh,
      );
      // player tracker with pulse
      const ph = st.player.segments[0];
      const nowT = performance.now(); const pulse = 5 + Math.sin(nowT / 200) * 2;
      ctx.fillStyle = "rgba(251,191,36,0.28)";
      ctx.beginPath();
      ctx.arc(mmX + ph.x * scale, mmY + ph.y * scale, pulse + 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fbbf24";
      ctx.strokeStyle = "#000";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(mmX + ph.x * scale, mmY + ph.y * scale, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // sweep radar line
      const sweepAng = (nowT / 1800) % (Math.PI * 2);
      const grad = ctx.createLinearGradient(
        mmCx,
        mmCy,
        mmCx + Math.cos(sweepAng) * mmR,
        mmCy + Math.sin(sweepAng) * mmR,
      );
      grad.addColorStop(0, "rgba(160,255,180,0)");
      grad.addColorStop(1, "rgba(160,255,180,0.35)");
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(mmCx, mmCy);
      ctx.lineTo(mmCx + Math.cos(sweepAng) * mmR, mmCy + Math.sin(sweepAng) * mmR);
      ctx.stroke();

      ctx.restore();

      // aesthetic ring border
      ctx.beginPath();
      ctx.arc(mmCx, mmCy, mmR, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255,255,255,0.28)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(mmCx, mmCy, mmR + 2, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(0,0,0,0.35)";
      ctx.lineWidth = 1;
      ctx.stroke();

      setScore(st.player.length - START_LEN);
      uiTick += dt;
      if (uiTick > 120) {
        uiTick = 0;
        setActivePowers({ ...st.player.powers });
      }

      if (!st.player.alive) {
        const s = st.player.length - START_LEN;
        const prev = loadStats();
        const next: Stats = {
          best: Math.max(prev.best, s),
          longest: Math.max(prev.longest, st.player.length),
          games: prev.games + 1,
          mostKills: Math.max(prev.mostKills, defeatsRef.current),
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

        const payout = matchPayout(s, defeatsRef.current);
        addCoins(payout);
        setLastPayout(payout);

        // Duck gameplay audio while the death screen is up.
        duckRef.current = 0.25;
        setMatchTime(Math.max(0, Math.round((Date.now() - matchStartRef.current) / 1000)));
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
  }, [started, skinId, mapId, avatarId, themeId, effectId]);

  // touch joystick
  const joyRef = useRef<HTMLDivElement>(null);
  const [joy, setJoy] = useState<{ base: Vec; knob: Vec } | null>(null);
  const touchIdRef = useRef<number | null>(null);

  const handleJoyStart = (e: React.TouchEvent) => {
    // first touch steers; any additional simultaneous touch = boost
    for (const t of Array.from(e.changedTouches)) {
      if (touchIdRef.current == null) {
        touchIdRef.current = t.identifier;
        setJoy({ base: { x: t.clientX, y: t.clientY }, knob: { x: t.clientX, y: t.clientY } });
      } else if (t.identifier !== touchIdRef.current) {
        if (stateRef.current) stateRef.current.boost = true;
      }
    }
  };
  const handleJoyMove = (e: React.TouchEvent) => {
    if (touchIdRef.current == null) return;
    const t = Array.from(e.changedTouches).find((tt) => tt.identifier === touchIdRef.current);
    if (!t || !joy) return;
    const dx = t.clientX - joy.base.x;
    const dy = t.clientY - joy.base.y;
    const max = 60;
    const d = Math.hypot(dx, dy) || 1;
    const cx = (dx / d) * Math.min(d, max);
    const cy = (dy / d) * Math.min(d, max);
    setJoy({ base: joy.base, knob: { x: joy.base.x + cx, y: joy.base.y + cy } });
    if (stateRef.current) stateRef.current.steer = { x: dx, y: dy };
  };
  const handleJoyEnd = (e: React.TouchEvent) => {
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === touchIdRef.current) {
        touchIdRef.current = null;
        setJoy(null);
        if (stateRef.current) stateRef.current.steer = null;
      }
    }
    // if no extra touches remain, turn boost off
    if (e.touches.length < 2 && stateRef.current) stateRef.current.boost = false;
  };


  const restart = () => {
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
    setDefeats(0);
    defeatsRef.current = 0;
    duckRef.current = 1;
    matchStartRef.current = Date.now();
    setStarted(true);
  };

  // ---- shop: locked cosmetics can be unlocked with gold coins ----
  const tierOf = (index: number, total: number, key?: string) =>
    RARITY[rarityFor(index, total, key)];
  const isOwned = (kind: string, id: string, index: number) =>
    index === 0 || owned.includes(itemKey(kind, id));
  const tryUnlock = (kind: string, id: string, index: number, total: number, select: () => void) => {
    if (isOwned(kind, id, index)) {
      select();
      return;
    }
    const cost = priceFor(index, total, itemKey(kind, id));
    if (coins < cost) {
      setShopMsg(`Need ${cost - coins} more coins 🪙`);
      setTimeout(() => setShopMsg(""), 2000);
      return;
    }
    addCoins(-cost);
    const next = [...owned, itemKey(kind, id)];
    setOwned(next);
    writeOwned(next);
    select();
    setShopMsg(`Unlocked for ${cost} 🪙`);
    setTimeout(() => setShopMsg(""), 2000);
  };


  const exitToMenu = () => {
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
          {/* Top players board — top-right, small, transparent */}
          <div className="pointer-events-none absolute right-2 top-2 max-w-[52vw] rounded-xl bg-black/25 px-2 py-1.5 text-[9px] shadow-md ring-1 ring-white/10 backdrop-blur-md sm:right-3 sm:top-3 sm:max-w-none sm:px-3 sm:py-2 sm:text-[10px]">
            <div className="mb-1 flex items-center justify-between gap-2 text-[8px] font-black tracking-widest text-white/80 sm:gap-3 sm:text-[9px]">
              <span>🌍 {server.toUpperCase()}</span>
              <span className="text-green-300">● LIVE</span>
            </div>
            <div className="space-y-0.5 font-mono">
              {topPlayers.slice(0, 8).map((p, i) => (
                <div
                  key={p.name + i}
                  className={`items-center gap-1.5 ${i >= 5 ? "hidden sm:flex" : "flex"}`}
                >
                  <span className="w-4 text-yellow-300/90">#{i + 1}</span>
                  <span>{p.flag}</span>
                  <span className="w-12 truncate font-bold sm:w-16" style={{ color: p.color }}>{p.name}</span>
                  <span className="ml-auto tabular-nums text-white/85">{p.score}</span>
                </div>
              ))}
            </div>
            <div className="mt-1 border-t border-white/10 pt-1 font-mono">
              <div className="flex items-center gap-2">
                <span className="w-5 text-white/60">YOU</span>
                <span className="ml-auto tabular-nums font-bold text-green-300">{score}</span>
              </div>
            </div>
          </div>

          {/* Live join feed — persistent world feel */}
          <div className="pointer-events-none absolute right-2 top-28 flex max-w-[60vw] flex-col items-end gap-1 sm:right-3 sm:top-40 sm:max-w-none">
            {joinFeed.map((j) => (
              <div key={j.id} className="truncate rounded-full bg-black/40 px-2.5 py-1 text-[9px] font-bold text-white/90 ring-1 ring-white/10 backdrop-blur animate-in fade-in slide-in-from-right sm:px-3 sm:text-[10px]">
                {j.text}
              </div>
            ))}
          </div>

          {/* Active powers */}
          <div className="pointer-events-none absolute left-14 top-2 flex flex-row flex-wrap gap-1 sm:left-16 sm:top-3">
            {(Object.keys(activePowers) as PowerType[]).map((k) => (
              <div
                key={k}
                className="flex items-center gap-1.5 rounded-full bg-black/40 px-2 py-1 text-[10px] backdrop-blur"
                style={{ boxShadow: `0 0 10px ${POWER_COLORS[k]}` }}
              >
                <span>{POWER_LABEL[k]}</span>
                <span className="text-white/60">
                  {Math.max(0, Math.ceil((activePowers[k] ?? 0) / 1000))}s
                </span>
              </div>
            ))}
          </div>

          {/* Settings button — top-left, smaller */}
          <button
            onClick={() => setShowSettings(true)}
            className="absolute left-2 top-2 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-black/30 text-base shadow-md ring-1 ring-white/15 backdrop-blur-md active:scale-95 sm:left-3 sm:top-3 sm:h-10 sm:w-10 sm:text-lg"
            aria-label="Settings"
          >
            ⚙️
          </button>

          {/* Bottom stats: LENGTH & KILLS — kept clear of the minimap on phones */}
          <div className="pointer-events-none absolute bottom-3 right-2 flex gap-2 sm:bottom-4 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:gap-3">
            <div className="flex items-center gap-2 rounded-2xl bg-[#0d3b1c]/90 px-3 py-2 shadow-lg ring-2 ring-black/30 backdrop-blur sm:gap-3 sm:px-5 sm:py-3">
              <span className="text-lg sm:text-2xl">📏</span>
              <div>
                <div className="text-base font-black leading-none sm:text-xl">{score}</div>
                <div className="text-[9px] tracking-widest text-white/70 sm:text-[10px]">LENGTH</div>
              </div>
            </div>
            <div className="flex items-center gap-2 rounded-2xl bg-[#0d3b1c]/90 px-3 py-2 shadow-lg ring-2 ring-black/30 backdrop-blur sm:gap-3 sm:px-5 sm:py-3">
              <span className="text-lg sm:text-2xl">💀</span>
              <div>
                <div className="text-base font-black leading-none sm:text-xl">{defeats}</div>
                <div className="text-[9px] tracking-widest text-white/70 sm:text-[10px]">KILLS</div>
              </div>
            </div>
          </div>


          {/* touch surface: first finger steers (joystick), any extra finger = boost */}
          <div
            ref={joyRef}
            onTouchStart={handleJoyStart}
            onTouchMove={handleJoyMove}
            onTouchEnd={handleJoyEnd}
            onTouchCancel={handleJoyEnd}
            className="absolute inset-0 z-10"
            style={{ touchAction: "none" }}
          />
          {joy && (
            <>
              <div
                className="pointer-events-none absolute rounded-full border-2 border-white/40 bg-white/10"
                style={{ left: joy.base.x - 60, top: joy.base.y - 60, width: 120, height: 120 }}
              />
              <div
                className="pointer-events-none absolute rounded-full bg-yellow-300/80"
                style={{ left: joy.knob.x - 25, top: joy.knob.y - 25, width: 50, height: 50 }}
              />
              <div className="pointer-events-none absolute bottom-24 left-1/2 -translate-x-1/2 rounded-full bg-black/50 px-3 py-1 text-[10px] font-bold text-white/80">
                tap with a 2nd finger to BOOST
              </div>
            </>
          )}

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
          <div className="w-full max-w-sm rounded-3xl bg-gradient-to-b from-[#7fc94a] to-[#4fa347] p-6 shadow-2xl ring-4 ring-[#2b6b23]">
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
        <div className="absolute inset-0 z-30 flex flex-col overflow-y-auto bg-gradient-to-b from-[#7fc94a] to-[#4fa347] p-4">
          <div className="mb-4 grid grid-cols-4 gap-2">
            {([
              { icon: "🎨", label: "THEMES" as const },
              { icon: "🐍", label: "SKINS" as const },
              { icon: "✨", label: "EFFECTS" as const },
              { icon: "😊", label: "AVATARS" as const },
            ]).map((tab) => {
              const active = skinsTab === tab.label;
              return (
                <button
                  key={tab.label}
                  onClick={() => setSkinsTab(tab.label)}
                  className={`flex flex-col items-center rounded-2xl border-2 border-[#2b6b23] p-2 shadow-[0_3px_0_#2b6b23] ${
                    active ? "bg-[#7fc94a]" : "bg-[#5cb340]"
                  }`}
                >
                  <div className="text-2xl">{tab.icon}</div>
                  <div className="text-[10px] font-black text-white">{tab.label}</div>
                </button>
              );
            })}
          </div>

          {/* wallet */}
          <div className="mb-3 flex items-center justify-center gap-2 rounded-full bg-black/35 px-4 py-2 text-sm font-black text-yellow-300 ring-2 ring-white/20">
            🪙 {coins} COINS
            {shopMsg && <span className="ml-2 text-[11px] font-bold text-white/90">{shopMsg}</span>}
          </div>
          <p className="mb-3 text-center text-[10px] font-bold text-white/70">
            Earn 🪙 {COINS_PER_KILL} per kill plus 🪙 15 for every 1000 score — unlock COMMON → MYTHIC gear.
          </p>

          {skinsTab === "SKINS" && (
            <div className="rounded-3xl bg-[#5cb340] p-4 shadow-inner ring-4 ring-[#2b6b23]">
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
                    <button
                      key={s.id}
                      onClick={() =>
                        tryUnlock("skin", s.id, idx, SKINS.length, () => {
                          setSkinId(s.id);
                          try { localStorage.setItem("slitherSkin", s.id); } catch { /* ignore */ }
                        })
                      }
                      className={`flex w-full items-center gap-3 rounded-2xl border-2 p-2 text-left transition ${
                        selected ? "border-yellow-300 bg-white/20" : "border-transparent bg-white/5 hover:bg-white/10"
                      } ${unlocked ? "" : "opacity-80"}`}
                    >
                      <div className="flex flex-1 items-center">
                        {[...Array(9)].map((_, i) => (
                          <div
                            key={i}
                            className="h-5 w-5 -ml-1.5 rounded-full ring-2 ring-black/20"
                            style={{
                              background: i % 2 === 0 ? s.colors[0] : s.colors[1],
                              transform: `translateY(${Math.sin(i * 0.7) * 4}px)`,
                              filter: unlocked ? undefined : "grayscale(0.7)",
                            }}
                          />
                        ))}
                        <div className="ml-1 flex h-6 w-6 items-center justify-center rounded-full bg-white text-xs">
                          {s.flag}
                        </div>
                      </div>
                      <div className="flex flex-col items-end">
                        <span className="text-sm font-bold text-white">{s.name}</span>
                        <span className="text-[8px] font-black tracking-wider" style={{ color: tier.color }}>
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
                          className="rounded-full bg-black/40 px-2 py-1 text-[10px] font-black"
                          style={{ color: tier.color, boxShadow: `0 0 0 2px ${tier.ring}` }}
                        >
                          🔒 {cost}🪙
                        </span>
                      )}

                    </button>
                  );
                })}

              </div>
            </div>
          )}

          {skinsTab === "AVATARS" && (
            <div className="rounded-3xl bg-[#5cb340] p-4 shadow-inner ring-4 ring-[#2b6b23]">
              <h2 className="mb-3 text-center text-lg font-black text-white drop-shadow">
                💀 PICK YOUR FACE 💀
              </h2>
              <div className="grid grid-cols-5 gap-2 sm:grid-cols-6">
                {AVATARS.map((a, idx) => {
                  const selected = avatarId === a.id;
                  const unlocked = isOwned("avatar", a.id, idx);
                  const tier = tierOf(idx, AVATARS.length, itemKey("avatar", a.id));
                  const cost = tier.price;
                  return (
                    <button
                      key={a.id}
                      onClick={() =>
                        tryUnlock("avatar", a.id, idx, AVATARS.length, () => {
                          setAvatarId(a.id);
                          try { localStorage.setItem("slitherAvatar", a.id); } catch { /* ignore */ }
                        })
                      }
                      className={`relative flex aspect-square flex-col items-center justify-center rounded-2xl border-2 text-3xl transition ${
                        selected
                          ? "border-yellow-300 bg-white/25 shadow-[0_0_0_3px_rgba(253,224,71,0.4)]"
                          : "border-transparent bg-white/10 hover:bg-white/20"
                      }`}
                      title={a.label}
                    >
                      <span className={unlocked ? "" : "opacity-40 grayscale"}>
                        {a.emoji || <span className="text-[10px] font-black text-white">NONE</span>}
                      </span>
                      {!unlocked && (
                        <span
                          className="absolute bottom-0.5 rounded-full bg-black/70 px-1 text-[8px] font-black"
                          style={{ color: tier.color }}
                        >
                          {cost}🪙
                        </span>
                      )}

                    </button>
                  );
                })}

              </div>
              <p className="mt-3 text-center text-[11px] font-bold text-white/80">
                Selected avatar is worn on your snake's face in game.
              </p>
            </div>
          )}

          {skinsTab === "THEMES" && (
            <div className="rounded-3xl bg-[#5cb340] p-4 shadow-inner ring-4 ring-[#2b6b23]">
              <h2 className="mb-3 text-center text-lg font-black text-white drop-shadow">
                🎨 CHOOSE YOUR THEME 🎨
              </h2>
              <div className="grid grid-cols-2 gap-2">
                {THEMES.map((t, idx) => {
                  const selected = themeId === t.id;
                  const unlocked = isOwned("theme", t.id, idx);
                  const tier = tierOf(idx, THEMES.length);
                  const cost = tier.price;
                  return (
                    <button
                      key={t.id}
                      onClick={() =>
                        tryUnlock("theme", t.id, idx, THEMES.length, () => {
                          setThemeId(t.id);
                          try { localStorage.setItem("slitherTheme", t.id); } catch { /* ignore */ }
                        })
                      }
                      className={`flex items-center gap-2 rounded-2xl border-2 p-2 text-left transition ${
                        selected ? "border-yellow-300 bg-white/25" : "border-transparent bg-white/10 hover:bg-white/20"
                      }`}
                    >
                      <div
                        className="h-8 w-8 shrink-0 rounded-full ring-2 ring-black/30"
                        style={{
                          background: `linear-gradient(135deg, ${t.colors[0]}, ${t.colors[1]})`,
                          boxShadow: `0 0 12px ${t.colors[1]}`,
                          filter: unlocked ? undefined : "grayscale(0.8)",
                        }}
                      />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-black text-white">{t.name}</div>
                        <div className="text-[8px] font-black tracking-wider" style={{ color: tier.color }}>
                          {tier.label}
                        </div>
                      </div>
                      {unlocked ? (
                        selected && <span className="ml-auto text-yellow-200">✓</span>
                      ) : (
                        <span
                          className="ml-auto rounded-full bg-black/40 px-1.5 py-0.5 text-[9px] font-black"
                          style={{ color: tier.color }}
                        >
                          🔒{cost}
                        </span>
                      )}

                    </button>
                  );
                })}

              </div>
            </div>
          )}

          {skinsTab === "EFFECTS" && (
            <div className="rounded-3xl bg-[#5cb340] p-4 shadow-inner ring-4 ring-[#2b6b23]">
              <h2 className="mb-3 text-center text-lg font-black text-white drop-shadow">
                ✨ CRAZY VISUAL EFFECTS ✨
              </h2>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {EFFECTS.map((e, idx) => {
                  const selected = effectId === e.id;
                  const unlocked = isOwned("effect", e.id, idx);
                  const tier = tierOf(idx, EFFECTS.length);
                  const cost = tier.price;
                  return (
                    <button
                      key={e.id}
                      onClick={() =>
                        tryUnlock("effect", e.id, idx, EFFECTS.length, () => {
                          setEffectId(e.id);
                          try { localStorage.setItem("slitherEffect", e.id); } catch { /* ignore */ }
                        })
                      }
                      className={`flex flex-col items-center rounded-2xl border-2 p-3 transition ${
                        selected
                          ? "border-yellow-300 bg-white/25 shadow-[0_0_20px_rgba(253,224,71,0.5)]"
                          : "border-transparent bg-white/10 hover:bg-white/20"
                      }`}
                    >
                      <div className={`text-3xl ${unlocked ? "" : "opacity-40 grayscale"}`}>{e.icon}</div>
                      <div className="mt-1 text-[11px] font-black text-white">{e.label}</div>
                      <div className="text-[8px] font-black tracking-wider" style={{ color: tier.color }}>
                        {tier.label}
                      </div>
                      {!unlocked && (
                        <div
                          className="mt-1 rounded-full bg-black/40 px-2 text-[9px] font-black"
                          style={{ color: tier.color }}
                        >
                          🔒 {cost}🪙
                        </div>
                      )}

                    </button>
                  );
                })}

              </div>
              <p className="mt-3 text-center text-[11px] font-bold text-white/80">
                Trails, sparks, and auras rendered around your snake in real time.
              </p>
            </div>
          )}


          <button
            onClick={() => setShowSkins(false)}
            className="mt-4 self-center rounded-full bg-green-500 px-10 py-3 font-black text-white shadow-[0_5px_0_#166534] ring-2 ring-white/40 active:translate-y-1 active:shadow-[0_2px_0_#166534]"
          >
            ✓ CONFIRM
          </button>
        </div>
      )}


      {/* Home screen */}
      {!started && !showSkins && !showCustom && (
        <div
          className="absolute inset-0 flex flex-col overflow-y-auto"
          style={{ background: "radial-gradient(120% 90% at 50% 20%, #241a52 0%, #120e33 45%, #07061a 100%)" }}
        >
          {/* hex grid + starfield */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-[0.18]"
            style={{
              backgroundImage:
                "repeating-linear-gradient(60deg, rgba(120,160,255,0.35) 0 1px, transparent 1px 34px), repeating-linear-gradient(-60deg, rgba(120,160,255,0.35) 0 1px, transparent 1px 34px), repeating-linear-gradient(0deg, rgba(120,160,255,0.25) 0 1px, transparent 1px 30px)",
            }}
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 animate-[pulse_7s_ease-in-out_infinite]"
            style={{
              background:
                "radial-gradient(circle at 20% 25%, rgba(56,189,248,0.18), transparent 45%), radial-gradient(circle at 82% 70%, rgba(217,70,239,0.18), transparent 45%)",
            }}
          />

          <div className="relative z-10 flex w-full flex-1 flex-col px-3 pb-6 pt-3 sm:px-5">
            {/* Top bar: profile card + coins + settings */}
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 rounded-2xl bg-white/5 px-2 py-1.5 ring-1 ring-white/15 backdrop-blur">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-b from-indigo-400 to-indigo-700 text-lg ring-2 ring-yellow-300/70">
                  {AVATARS.find((a) => a.id === avatarId)?.emoji || "🐍"}
                </div>
                <div className="min-w-[86px]">
                  <div className="truncate text-[11px] font-black text-white">{nickname || "Player"}</div>
                  <div className="text-[8px] font-bold uppercase tracking-wide text-white/50">
                    Lv. {1 + Math.floor(stats.games / 3)}
                  </div>
                  <div className="mt-0.5 h-1 w-full overflow-hidden rounded-full bg-white/15">
                    <div className="h-full rounded-full bg-gradient-to-r from-fuchsia-400 to-violet-500" style={{ width: `${(stats.games % 3) * 33 + 10}%` }} />
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5 rounded-full bg-black/50 px-3 py-1.5 ring-1 ring-yellow-300/40">
                  <span className="text-base">🪙</span>
                  <span className="text-sm font-black tabular-nums text-yellow-300">{coins}</span>
                </div>
                <button
                  onClick={() => setShowSettings(true)}
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600/70 text-lg ring-1 ring-white/20 active:translate-y-0.5"
                >
                  ⚙️
                </button>
              </div>
            </div>

            {/* Title */}
            <div className="mt-2 flex flex-col items-center">
              <h1
                className="animate-[bob_3s_ease-in-out_infinite] text-center text-3xl font-black uppercase leading-none tracking-tight sm:text-5xl"
                style={{ WebkitTextStroke: "2px #06210c", textShadow: "0 5px 18px rgba(34,197,94,0.55)" }}
              >
                <span style={{ color: "#4ade80" }}>SNAKE</span>
                <br />
                <span style={{ color: "#e5e7eb", WebkitTextStroke: "2px #0b1220" }}>ARENA</span>
              </h1>
            </div>

            {/* Body: side rail + play buttons */}
            <div className="mt-3 flex flex-1 items-start gap-3">
              <div className="flex flex-col gap-2">
                {[
                  { icon: "🛒", label: "SHOP", color: "from-violet-500 to-violet-700", onClick: () => { setSkinsTab("SKINS"); setShowSkins(true); } },
                  { icon: "🐍", label: "SKINS", color: "from-emerald-500 to-emerald-700", onClick: () => { setSkinsTab("THEMES"); setShowSkins(true); } },
                  { icon: "📊", label: "STATS", color: "from-sky-500 to-sky-700", onClick: () => setShowStatsPanel(true) },
                  { icon: "🏆", label: "RANKS", color: "from-rose-500 to-rose-700", onClick: () => setShowLeaderboard(true) },
                ].map((b) => (
                  <button key={b.label} onClick={b.onClick} className="flex flex-col items-center">
                    <div className={`flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-b ${b.color} text-xl ring-1 ring-white/25 shadow-[0_4px_14px_rgba(0,0,0,0.5)] active:translate-y-0.5 sm:h-14 sm:w-14 sm:text-2xl`}>
                      {b.icon}
                    </div>
                    <span className="mt-0.5 text-[8px] font-black tracking-wide text-white/70">{b.label}</span>
                  </button>
                ))}
              </div>

              <div className="flex flex-1 flex-col items-center gap-2">
                {/* Nickname */}
                <div className="flex w-full max-w-sm items-center gap-2 rounded-xl bg-white/5 px-3 py-1.5 ring-1 ring-white/15">
                  <span className="text-white/50">👤</span>
                  <input
                    value={nickname}
                    onChange={(e) => {
                      setNickname(e.target.value);
                      try { localStorage.setItem("slitherNick", e.target.value); } catch { /* ignore */ }
                    }}
                    placeholder="Enter Nickname"
                    className="flex-1 bg-transparent text-sm text-white placeholder-white/40 outline-none"
                    maxLength={16}
                  />
                </div>

                <button
                  onClick={startGame}
                  className="flex w-full max-w-sm items-center gap-3 rounded-xl bg-gradient-to-b from-amber-400 to-orange-500 px-4 py-2 text-left ring-1 ring-amber-200/60 shadow-[0_6px_20px_rgba(251,146,60,0.35)] active:translate-y-0.5"
                >
                  <span className="text-2xl">🌐</span>
                  <span>
                    <span className="block text-base font-black leading-tight text-white sm:text-lg">PLAY ONLINE</span>
                    <span className="block text-[10px] font-bold text-white/85">Play against real players</span>
                  </span>
                </button>

                <button
                  onClick={() => setShowCustom(true)}
                  className="flex w-full max-w-sm items-center gap-3 rounded-xl bg-gradient-to-b from-sky-500 to-blue-700 px-4 py-2 text-left ring-1 ring-sky-200/50 shadow-[0_6px_20px_rgba(56,189,248,0.3)] active:translate-y-0.5"
                >
                  <span className="text-2xl">👥</span>
                  <span>
                    <span className="block text-base font-black leading-tight text-white sm:text-lg">PLAY WITH FRIENDS</span>
                    <span className="block text-[10px] font-bold text-white/85">Create or join a room</span>
                  </span>
                </button>

                <button
                  onClick={startGame}
                  className="flex w-full max-w-sm items-center gap-3 rounded-xl bg-gradient-to-b from-violet-500 to-purple-700 px-4 py-2 text-left ring-1 ring-violet-200/50 shadow-[0_6px_20px_rgba(168,85,247,0.3)] active:translate-y-0.5"
                >
                  <span className="text-2xl">🤖</span>
                  <span>
                    <span className="block text-base font-black leading-tight text-white sm:text-lg">PLAY AI</span>
                    <span className="block text-[10px] font-bold text-white/85">Play against bots</span>
                  </span>
                </button>

                <div className="mt-1 flex w-full max-w-sm items-center gap-2 rounded-xl bg-white/5 px-3 py-1.5 ring-1 ring-white/15">
                  <span className="text-xl">🎁</span>
                  <span className="flex-1">
                    <span className="block text-[10px] font-black text-white">DAILY REWARD</span>
                    <span className="block text-[9px] font-bold tabular-nums text-white/60">
                      {(() => {
                        const left = 86400 - Math.floor((nowTick || Date.now()) / 1000) % 86400;
                        const h = String(Math.floor(left / 3600)).padStart(2, "0");
                        const m = String(Math.floor((left % 3600) / 60)).padStart(2, "0");
                        const s = String(left % 60).padStart(2, "0");
                        return `${h}:${m}:${s}`;
                      })()}
                    </span>
                  </span>
                  <button
                    onClick={() => setShowServers(true)}
                    className="rounded-lg bg-white/10 px-2 py-1 text-[9px] font-black text-white/80 ring-1 ring-white/15"
                  >
                    🌍 {server.toUpperCase()}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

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
                  <div className="text-[9px] uppercase text-white/50">{s.l}</div>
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

            <div className="mt-4 flex rounded-xl bg-white/5 p-1 ring-1 ring-white/10">
              {(["GLOBAL", "WEEKLY", "FRIENDS"] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setLbTab(t)}
                  className={`flex-1 rounded-lg py-2 text-[11px] font-black tracking-wide ${
                    lbTab === t ? "bg-violet-600 text-white" : "text-white/60"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="mt-3 rounded-2xl bg-white/5 p-2 ring-1 ring-white/10">
              <div className="flex px-2 pb-1 text-[9px] font-black tracking-widest text-white/40">
                <span className="w-10">RANK</span>
                <span className="flex-1">PLAYER</span>
                <span>SCORE</span>
              </div>
              {(() => {
                const div = lbTab === "GLOBAL" ? 1 : lbTab === "WEEKLY" ? 3 : 9;
                const rows = topPlayers
                  .map((p) => ({ ...p, score: Math.round(p.score / div) }))
                  .concat([{ name: nickname || "You", flag: "🎮", color: "#4ade80", score: stats.best }])
                  .sort((a, b) => b.score - a.score)
                  .slice(0, 10);
                return rows.map((p, i) => {
                  const you = p.name === (nickname || "You");
                  return (
                    <div
                      key={`${p.name}-${i}`}
                      className={`flex items-center gap-2 rounded-xl px-2 py-2 ${
                        you ? "bg-emerald-500/15 ring-1 ring-emerald-400/40" : i % 2 ? "bg-white/[0.03]" : ""
                      }`}
                    >
                      <span className="w-10 text-center text-sm font-black text-white/70">
                        {i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : i + 1}
                      </span>
                      <span
                        className="flex h-8 w-8 items-center justify-center rounded-full text-sm ring-2 ring-white/15"
                        style={{ background: p.color }}
                      >
                        {p.flag}
                      </span>
                      <span className={`flex-1 truncate text-sm font-bold ${you ? "text-emerald-300" : "text-white"}`}>
                        {p.name}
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


      {showCustom && (
        <CustomRoom
          nickname={nickname}
          color={resolveColors(themeId, skinId)[0]}
          glow={resolveColors(themeId, skinId)[1]}
          avatar={AVATARS.find((a) => a.id === avatarId)?.emoji || ""}
          effectId={effectId}
          soundVol={soundVol}
          musicVol={musicVol}
          onExit={() => setShowCustom(false)}
        />
      )}


      {dead && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/85 p-4 backdrop-blur">
          <div
            className="w-full max-w-sm rounded-3xl p-5 ring-1 ring-white/12"
            style={{ background: "radial-gradient(120% 100% at 50% 0%, #2a1030 0%, #120b26 60%, #0a0719 100%)" }}
          >
            <h2
              className="text-center text-3xl font-black tracking-wide sm:text-4xl"
              style={{ color: "#f43f5e", textShadow: "0 0 22px rgba(244,63,94,0.55)" }}
            >
              GAME OVER
            </h2>

            <div className="mt-3 text-center">
              <div className="text-[10px] font-black tracking-widest text-white/50">SCORE</div>
              <div className="text-4xl font-black tabular-nums text-white">{score.toLocaleString()}</div>
              <div className="mt-1 text-[10px] font-black tracking-widest text-yellow-300/90">BEST SCORE</div>
              <div className="text-lg font-black tabular-nums text-yellow-300">{stats.best.toLocaleString()}</div>
            </div>

            <div className="mx-auto mt-3 flex w-fit items-center gap-2 rounded-full bg-yellow-400/10 px-4 py-1.5 ring-1 ring-yellow-300/40">
              <span className="text-lg">🪙</span>
              <span className="text-lg font-black text-yellow-300">+{lastPayout}</span>
            </div>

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
              onClick={restart}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-amber-400 to-orange-500 py-2.5 font-black text-white ring-1 ring-amber-200/50 active:translate-y-0.5"
            >
              🔄 PLAY AGAIN
            </button>
            <button
              onClick={() => { setDead(false); setStarted(false); }}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-sky-500 to-blue-700 py-2.5 font-black text-white ring-1 ring-sky-200/40 active:translate-y-0.5"
            >
              🏠 HOME
            </button>
            <button
              onClick={() => { setDead(false); setStarted(false); setShowLeaderboard(true); }}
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

