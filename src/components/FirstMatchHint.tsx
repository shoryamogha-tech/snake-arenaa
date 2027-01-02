import { useEffect, useState } from "react";

const KEY = "slitherTutorialSeen";

/** Shown once, over the first match. It never blocks the controls. */
export function FirstMatchHint() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (localStorage.getItem(KEY)) return;
    setVisible(true);
    const timer = window.setTimeout(() => { setVisible(false); localStorage.setItem(KEY, "1"); }, 8000);
    return () => window.clearTimeout(timer);
  }, []);
  return visible ? (
    <div className="first-hint" role="status">
      <b>Steer:</b> drag or move the mouse<br />
      <b>Boost:</b> hold ⚡ or Space<br />
      <b>Win:</b> eat food, and make others crash into your body
    </div>
  ) : null;
}
