import { useEffect, useState } from "react";
import { LEVEL_EVENT, levelInfo, levelName, totalXp } from "@/lib/levels";

export function usePlayerLevel() {
  const [xp, setXp] = useState(0);
  useEffect(() => {
    const update = () => setXp(totalXp());
    update();
    window.addEventListener(LEVEL_EVENT, update);
    return () => window.removeEventListener(LEVEL_EVENT, update);
  }, []);
  return levelInfo(xp);
}

export function LevelBar() {
  const info = usePlayerLevel();
  return (
    <div className="level-bar">
      <div><strong>{info.name}</strong><span>{info.needed ? `${info.into}/${info.needed} XP` : "MAX"} · {info.difficulty}</span></div>
      <div className="level-track"><i style={{ width: `${info.needed ? (info.into / info.needed) * 100 : 100}%` }} /></div>
    </div>
  );
}

export function LevelUp() {
  const [level, setLevel] = useState(0);
  useEffect(() => {
    let timer = 0;
    const onLevel = (event: Event) => {
      const { from, to } = (event as CustomEvent<{ from: number; to: number }>).detail;
      if (to <= from) return;
      setLevel(to);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setLevel(0), 3000);
    };
    window.addEventListener(LEVEL_EVENT, onLevel);
    return () => { window.removeEventListener(LEVEL_EVENT, onLevel); window.clearTimeout(timer); };
  }, []);
  return level ? <div className="level-up" role="status">⭐ LEVEL UP!<span>{levelName(level)}</span></div> : null;
}
