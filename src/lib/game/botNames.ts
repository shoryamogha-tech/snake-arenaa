const FIRST = ["Aarav", "Riya", "Kabir", "Meera", "Arjun", "Isha", "Vivaan", "Anaya", "Rohan", "Zoya", "Leo", "Mia", "Noah", "Luna", "Ethan", "Sofia", "Lucas", "Emma", "Kenji", "Yuki", "Mateo", "Lara", "Omar", "Nina", "Dev", "Tara", "Sam", "Ivy", "Max", "Ava", "Aditya", "Saanvi", "Ishaan", "Diya", "Krish", "Nisha", "Rahul", "Priya", "Neel", "Kiara", "Liam", "Chloe", "Oliver", "Grace", "Hugo", "Elena", "Diego", "Carla", "Ali", "Hana", "Ravi", "Pooja", "Finn", "Ruby", "Theo", "Nora",
  "ShadowFox", "PixelKing", "NightOwl", "Blaze", "Viper", "Comet", "Turbo", "Nova", "Mango", "Ninja", "Falcon", "Echo", "Frost", "Rocket", "Pepper", "Cobra", "Storm", "Biscuit", "Zed", "Orbit", "Maverick", "Pika", "Sushi", "Raven", "Jinx", "Bolt", "Cosmo", "Waffle", "Tiger", "Ghost"];
const TAGS = ["", "", "_07", "99", "x", "_yt", "Pro", ".k", "21", "_", "OP", "zz"];

/** A player-style name that nobody in `taken` already has; the new name is added to it. */
export function botName(taken: Set<string>, random: () => number = Math.random): string {
  // While unused base names remain, never hand out a second version of one.
  const used = [...taken].map((name) => name.toLowerCase());
  const free = FIRST.filter((base) => !used.some((name) => name.startsWith(base.toLowerCase())));
  const pool = free.length ? free : FIRST;
  for (let attempt = 0; attempt < 80; attempt++) {
    const first = pool[Math.floor(random() * pool.length)]!;
    const name = `${random() < 0.3 ? first.toLowerCase() : first}${TAGS[Math.floor(random() * TAGS.length)]}`;
    if (!taken.has(name)) { taken.add(name); return name; }
  }
  const fallback = `${FIRST[0]}${taken.size}`;
  taken.add(fallback);
  return fallback;
}

export const botLevel = (random: () => number = Math.random) => 1 + Math.floor(random() * random() * 30);
export const BOT_SIZE = 1.2;
