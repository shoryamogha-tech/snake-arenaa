# SnakeArena gameplay polish

## Goal
Keep the existing game and its working modes, rewards, cosmetics, and multiplayer. Make verified improvements to movement consistency, control response, performance, and stability without rebuilding the app or promising that every possible bug is eliminated.

## Work
1. Reproduce the current Practice/AI flow and inspect the public-server fallback and Custom Match loops; use preview telemetry and focused tests to identify concrete issues.
2. Stabilize frame timing and movement, bound work during long frames/background-tab returns, and optimize the measured collision, food, bot, and rendering hot paths while preserving gameplay rules.
3. Refine touch, mouse, and keyboard steering/boost behavior, including pointer cancellation and focus/visibility changes.
4. Exercise a real match on mobile-sized and desktop viewports, run relevant tests, and check current build/runtime diagnostics. Keep any hosting or device-only validation limits explicit.

## Technical details
- The classic AI game is implemented in `src/routes/index.tsx`; Custom Match has a separate canvas loop in `src/components/CustomRoom.tsx`; public play uses `LiveArena` and the authoritative server in `multiplayer/server.ts` when configured.
- Preserve the server-authoritative public match and honest AI fallback; do not alter economy, progression, matchmaking rules, or add visual effects that cost gameplay responsiveness.
- Prefer focused, testable changes in existing game modules; do not replace the game architecture as part of this pass.
