# SnakeArena professional upgrade

## Goal
Upgrade the existing portrait-first SnakeArena into a stable commercial-quality mobile game without replacing working features. Gameplay responsiveness, multiplayer honesty, stability, performance, and controls remain ahead of visual polish and progression.

## What the audit found
- The classic arena is a Canvas game and already avoids per-frame React rendering, but collision, food, and AI searches scan large arrays and cause frame spikes.
- Classic and Custom Room modes maintain separate copies of movement, food, collisions, controls, and rendering, so fixes can drift between modes.
- Custom Rooms connect real players, but movement, kills, scores, and rewards remain peer/client trusted rather than server authoritative.
- “Play Online” currently launches the same local-bot match as “Play Offline.” It must not be presented as genuine multiplayer until matchmaking infrastructure exists.
- Generic colored orbs remain the main food. The requested ice cream, burger, and pizza system is not yet implemented.
- Profiles, XP, coins, and a global leaderboard exist in partial form; missions, achievements, daily rewards, friends, secure ownership, and multi-board rankings do not.

## Implementation sequence

### 1. Stabilize the shared game engine
- Extract shared gameplay types, constants, simulation rules, input state, and render-quality options from the two large screens without changing current outcomes.
- Introduce a fixed physics timestep with interpolation, a uniform spatial grid for nearby food/body queries, bounded catch-up, pooled particles, and measured low/medium/high rendering paths.
- Keep Canvas rendering and all existing maps, skins, effects, sounds, radar, power-ups, and room behavior working during extraction.
- Add focused tests for movement distance, growth, boost drain/recovery, food values, boundary/collision rules, and difficulty tuning.

### 2. Complete controls and food
- Add mobile joystick handedness, Low/Medium/High sensitivity, a large dedicated boost control, optional vibration, and page-scroll prevention.
- Keep desktop mouse steering; add Space boost and ESC pause.
- Replace primary generic food with centrally configured ice cream (70%, +1), burger (25%, +5), and pizza (5%, +15), using original Canvas artwork and tiered collection feedback.
- Add smooth camera following/zoom, safe spawning, continuous body growth, score popups, food sounds, and an energy-based boost that recovers naturally.

### 3. Make modes honest and reliable
- Rename the current bot mode to Play vs AI and add Easy, Normal, and Hard behavior profiles.
- Do not claim public online play until a persistent authoritative match server is connected.
- Upgrade existing Custom Rooms to 2–10 players, ready status, host transfer, reconnect states, remote interpolation, synchronized food/death/results, and repeatable two-client tests.
- Preserve room codes, durations, lobby flow, host start, rewarded respawn, spectating, rematch, and current cosmetics/audio.

### 4. Add authoritative public multiplayer
- Integrate a supported persistent game server for matchmaking and authoritative simulation; use the existing backend for accounts, durable results, social data, and configuration.
- Validate movement, collisions, food, kills, scores, and rewards server-side; add snapshots, interpolation, disconnect detection, reconnection, and lifecycle cleanup.
- Keep local bots explicitly labeled and use them only to fill matches when server rules allow.

### 5. Secure progression and social systems
- Replace client-controlled balances and ownership with server-validated match results and an auditable coin transaction ledger.
- Expand guest profiles with level/XP, complete statistics, achievements, three daily missions, and a seven-day reward cycle with duplicate-claim protection.
- Add requested global, weekly, friends, and country leaderboards for score, length, kills, and survival.
- Add friend requests, presence, room invitations, and result sharing with privacy-safe defaults.
- Keep new players at level 0 and coins 0. Do not add traditional rank tiers or rank points.

### 6. Finish screens, monetization preparation, and QA
- Polish the current animated portrait home, HUD, settings, shop, lobby, match-state screens, and game-over details without replacing their established style.
- Complete settings for audio, vibration, graphics, sensitivity, handedness, language, privacy, and account; persist safe device preferences.
- Retain the native rewarded-ad bridge, add modular double-coin/bonus/trial hooks, and keep real ads and purchases disabled until native/store configuration is supplied.
- Test complete matches, controls, AI, two-client rooms, reconnect/restart, progression, purchases/equips, cloud saving, responsiveness, FPS, memory, network behavior, console errors, and permissions.

## Technical boundaries
- Genuine public multiplayer needs a persistent authoritative game server; database change subscriptions are not suitable for high-frequency authoritative simulation.
- Real AdMob and purchases require an Android shell, production IDs/products, and store-side configuration.
- Work will be delivered in the phases above so each phase remains playable and testable; working features will not be removed to simulate completion.

## Acceptance criteria
- No visible button is a placeholder and no AI opponent is represented as a real player.
- Physics and collisions produce the same result across frame rates and graphics settings.
- Mobile controls remain usable on small/large phones and tablets; desktop controls remain functional.
- Competitive score, kill, coin, reward, and ownership changes are not accepted directly from an untrusted client.
- Existing Custom Room, cosmetics, audio, radar, progression data, and rewarded-respawn behavior survive the upgrade.
- Final reporting clearly separates tested behavior, measured performance, external configuration, and remaining risks.