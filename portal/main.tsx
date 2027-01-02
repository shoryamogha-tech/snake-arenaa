import { createRoot } from "react-dom/client";
import { Route } from "../src/routes/index";
import { initPlatform } from "../src/lib/platform";
import "../src/styles.css";

const Game = Route.options.component!;
document.documentElement.classList.add("offline-only");
createRoot(document.getElementById("root")!).render(<Game />);
void initPlatform();
// Arrow keys and space must not scroll the portal page around the game.
window.addEventListener("keydown", (e) => { if ([" ", "ArrowUp", "ArrowDown"].includes(e.key)) e.preventDefault(); });
window.addEventListener("wheel", (e) => { if (!(e.target as Element).closest(".overflow-y-auto,.cosmetic-shop")) e.preventDefault(); }, { passive: false });
